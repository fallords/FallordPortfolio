import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

/*
 * The screen-space work of the stage, after igloo.inc's own (read from its shipped shaders, re-made here):
 * the change of scene between two stations (CutPass) and the void the floating stations hang in: cloudy mist and a
 * twinkling dot grid (voidBackground). Blue noise is stood in for by interleaved gradient noise, computed in the shader.
 */

const COMMON = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Interleaved gradient noise: an even, blue-noise-like dither, offset each frame.
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/**
 * The change of scene between two stations: A (the one being left) and B (the one arriving), each from its own camera.
 * As `progress` goes 0 to 1 a diagonal "ice cut" climbs from the lower left, its edge clean and antialiased, a thin
 * bright line with a soft glow; the old view drifts up and away, the new one rises from below, with a light spectral
 * blur only near the cut. No torn rows or scan lines: the change reads as one smooth, sharp move.
 * Scrubbed by the path, so it runs backwards as well. `setup(which)` readies the scene for a camera before it renders.
 */
export class CutPass extends Pass {
    progress = 0;
    time = 0;
    private rtA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    private rtB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    private quad: FullScreenQuad;
    private uniforms: Record<string, THREE.IUniform>;

    constructor(
        private scene: THREE.Scene,
        private camA: THREE.Camera,
        private camB: THREE.Camera,
        noise: THREE.Texture,
        private setup: (which: 0 | 1) => void,
    ) {
        super();
        this.uniforms = { tA: { value: null }, tB: { value: null }, tN: { value: noise }, uP: { value: 0 }, uAspect: { value: 1 }, uTime: { value: 0 } };
        this.quad = new FullScreenQuad(
            new THREE.ShaderMaterial({
                uniforms: this.uniforms,
                vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position, 1.0); }`,
                fragmentShader: /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform sampler2D tN;
uniform float uP;
uniform float uAspect;
uniform float uTime;
varying vec2 vUv;
${COMMON}
vec2 barrel(vec2 c, float amt) { vec2 cc = c - 0.5; return c + cc * dot(cc, cc) * amt; }
// Weights across the spectrum, red at t = 0 through green to blue at t = 1.
vec3 spectrum(float t) {
    float lo = step(t, 0.5);
    float w = clamp(1.0 - abs(2.0 * clamp((t - 1.0 / 6.0) / (4.0 / 6.0), 0.0, 1.0) - 1.0), 0.0, 1.0);
    return pow(vec3(lo, 1.0, 1.0 - lo) * vec3(1.0 - w, w, 1.0 - w), vec3(1.0 / 2.2));
}
// A barrel blur split into colours: five taps, each a little further out, each a different hue.
vec3 aberrate(sampler2D tex, vec2 uv, float amt) {
    if (amt < 0.002) return texture2D(tex, uv).rgb;
    vec3 sum = vec3(0.0);
    vec3 sw = vec3(0.0);
    for (int i = 0; i < 5; i++) {
        float t = float(i) / 5.0;
        vec3 w = spectrum(t);
        sw += w;
        sum += w * texture2D(tex, barrel(uv, amt * t)).rgb;
    }
    return sum / sw;
}
void main() {
    float P = uP;
    vec2 q = vec2((vUv.x - 0.5) * uAspect + 0.5, vUv.y);
    // The cut: one clean diagonal line of fractured ice, its facets large and few, climbing the screen with the scroll.
    float b = texture2D(tN, q * 0.35 + 0.37).r;
    float r = texture2D(tN, q * 0.6).r;
    float slope = 0.2 * uAspect;
    float d = vUv.y + (vUv.x + (b * 2.0 - 1.0) * 0.3) * slope;
    float front = mix(-0.45 * slope - 0.12, 1.0 + 1.45 * slope + 0.12, P);
    float dj = d + (r - 0.5) * 0.08;
    // Antialiased at the screen's own resolution, so the edge stays sharp at any size.
    float aa = fwidth(dj) * 1.5;
    float cut = 1.0 - smoothstep(front - aa, front + aa, dj);
    // The old view drifts up and a little away, the new one rises from below and settles: both move, smoothly.
    float E = P * P * (3.0 - 2.0 * P);
    vec2 uvA = (vUv - 0.5) * (1.0 + 0.05 * E) + 0.5 - vec2(0.0, 0.22 * E);
    float Q = 1.0 - E;
    vec2 uvB = (vUv - 0.5) * (1.0 - 0.05 * Q) + 0.5 + vec2(0.0, 0.22 * Q);
    // A light spectral blur, only near the cut, dithered to hide banding.
    float n = ign(gl_FragCoord.xy + 5.588238 * mod(floor(uTime * 60.0), 64.0));
    float near = 1.0 - smoothstep(0.0, 0.25, abs(dj - front));
    vec3 c = mix(aberrate(tA, uvA, 1.2 * near * n), aberrate(tB, uvB, 1.2 * near * n), cut);
    // The edge of the ice: a thin bright line and a soft glow just behind it.
    float edge = 1.0 - smoothstep(0.0, aa * 2.0 + 0.002, abs(dj - front));
    float glow = (1.0 - smoothstep(0.0, 0.05, abs(dj - front))) * 0.12;
    c += vec3(0.92, 0.96, 1.0) * (edge * 0.35 + glow);
    gl_FragColor = vec4(c, 1.0);
}`,
            }),
        );
    }

    setSize(width: number, height: number) {
        this.rtA.setSize(width, height);
        this.rtB.setSize(width, height);
        this.uniforms.uAspect!.value = width / height;
    }

    render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget) {
        const out = this.renderToScreen ? null : writeBuffer;
        if (this.progress <= 0 || this.progress >= 1) {
            const which = this.progress >= 1 ? 1 : 0;
            this.setup(which);
            renderer.setRenderTarget(out);
            renderer.clear();
            renderer.render(this.scene, which ? this.camB : this.camA);
            return;
        }
        this.setup(0);
        renderer.setRenderTarget(this.rtA);
        renderer.clear();
        renderer.render(this.scene, this.camA);
        this.setup(1);
        renderer.setRenderTarget(this.rtB);
        renderer.clear();
        renderer.render(this.scene, this.camB);
        this.uniforms.tA!.value = this.rtA.texture;
        this.uniforms.tB!.value = this.rtB.texture;
        this.uniforms.uP!.value = this.progress;
        this.uniforms.uTime!.value = this.time;
        renderer.setRenderTarget(out);
        this.quad.render(renderer);
    }

    dispose() {
        this.rtA.dispose();
        this.rtB.dispose();
        (this.quad.material as THREE.Material).dispose();
        this.quad.dispose();
    }
}

/**
 * The void the stations after the keep float in, drawn in screen space behind everything (igloo's portfolio
 * background): two pale blue-greys mixed by two drifting samples of a noise, a grid of dots each twinkling on its own
 * phase. Everything moves with time and with `uProgress` (the path), at different speeds. Show `group` only while a station after the keep is being drawn.
 */
export function voidBackground(noise: THREE.Texture) {
    const uniforms = {
        tN: { value: noise },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uAspect: { value: 1 },
        uC1: { value: new THREE.Color(0x868f9d) },
        uC2: { value: new THREE.Color(0xbcc3ce) },
    };
    const group = new THREE.Group();

    const bg = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader: /* glsl */ `
uniform sampler2D tN;
uniform float uTime;
uniform float uProgress;
uniform float uAspect;
uniform vec3 uC1;
uniform vec3 uC2;
varying vec2 vUv;
${COMMON}
void main() {
    vec2 s = vUv;
    s.x *= uAspect;
    s *= 0.3;
    float t = uTime * 0.075;
    vec2 o1 = vec2(-t, t * 0.25) - vec2(0.0, uProgress * 0.03);
    vec2 o2 = vec2(t, -t * 0.5) - vec2(0.0, uProgress * 0.015);
    float pr = (texture2D(tN, s + o1).r + texture2D(tN, s * 0.5 + o2).r) * 0.5;
    vec3 c = mix(uC1, uC2, smoothstep(0.1, 0.9, pr));
    c *= mix(0.92, 1.05, (vUv.x + vUv.y) * 0.5);
    // The dots scroll faster than the clouds.
    vec2 du = s * 45.0 + vec2(0.0, -uProgress * 4.0);
    vec2 cell = floor(du);
    float rr = length(fract(du) - 0.5);
    float aa = fwidth(du.x);
    float dots = 1.0 - smoothstep(0.045 - aa, 0.045 + aa, rr);
    float fade = 1.0 - abs(fract(h21(cell) + uTime * 0.1) - 0.5) * 2.0;
    c += dots * fade * 0.35;
    c += (ign(gl_FragCoord.xy) - 0.5) * 0.02;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`,
            depthTest: false,
            depthWrite: false,
        }),
    );
    bg.frustumCulled = false;
    bg.renderOrder = -3;
    group.add(bg);

    return { group, uniforms };
}
