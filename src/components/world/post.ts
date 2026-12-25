import * as THREE from "three";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { hash } from "./kit";

/*
 * The screen-space work of the stage, after igloo.inc's own (read from its shipped shaders, re-made here):
 * the change of scene between two stations (CutPass) and the void the later stations stand in: pools of light, smoke,
 * blurred runes and a fine grid of points (voidBackground). Blue noise is stood in for by interleaved gradient noise, computed in the shader.
 */

const COMMON = /* glsl */ `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// Interleaved gradient noise: an even, blue-noise-like dither, offset each frame.
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/**
 * The night's print: filmic tone mapping, then blacks set down, a firmer curve and a little more colour, so the lanterns
 * stand warm against the blue. A grain under one step of the screen's keeps the dark sky from banding. Call before any
 * material is compiled. It is part of every material on a phone, and of the last pass elsewhere.
 */
export function nightGrade() {
    const chunk = THREE.ShaderChunk as Record<string, string>;
    chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment!.replace(
        "vec3 CustomToneMapping( vec3 color ) { return color; }",
        /* glsl */ `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = pow( ACESFilmicToneMapping( color ), vec3( 1.0 / 2.2 ) );
    c = max( c - 0.045, 0.0 ) * 1.12;
    c = min( c, 1.0 );
    c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.55 );
    c = max( mix( vec3( dot( c, vec3( 0.3, 0.59, 0.11 ) ) ), c, 1.12 ), 0.0 );
    c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 170.0;
    return pow( max( c, 0.0 ), vec3( 2.2 ) );
}`,
    );
    return THREE.CustomToneMapping;
}

/**
 * The last print of the picture as a lens and film would give it: colours parting slightly toward the corners, where a
 * lens is weakest, and a fine moving grain, strongest in the dark. `time` moves the grain.
 */
export class PrintPass extends OutputPass {
    set time(t: number) {
        this.grain.value = t;
    }
    private grain = { value: 0 };
    constructor() {
        super();
        const mat = this.material as THREE.RawShaderMaterial;
        mat.uniforms.uTime = this.grain;
        mat.fragmentShader = mat.fragmentShader
            .replace("uniform sampler2D tDiffuse;", "uniform sampler2D tDiffuse;\nuniform float uTime;")
            .replace(
                "gl_FragColor = texture2D( tDiffuse, vUv );",
                `vec2 off = vUv - 0.5;
off *= dot(off, off) * 0.0025;
gl_FragColor = vec4(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b, 1.0);`,
            )
            .replace(
                /\}\s*$/,
                `vec2 g = fract((gl_FragCoord.xy + floor(uTime * 24.0) * vec2(7.13, 3.71)) * vec2(0.1031, 0.1137));
g += dot(g, g.yx + 33.33);
gl_FragColor.rgb += (fract((g.x + g.y) * g.x * 7.7) - 0.5) * 0.045 * (1.0 - 0.7 * gl_FragColor.g);
}`,
            );
    }
}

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
    readonly rtA = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    readonly rtB = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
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

/** A few letters of the futhark, each a list of strokes: x, y, x, y... in letter heights from its stem's top. */
const STEM = [0, 0, 0, 1];
const RUNES = [
    [STEM, [0, 0.08, 0.4, 0.3]],
    [STEM, [0, 0.08, 0.4, 0.3], [0, 0.34, 0.4, 0.56]],
    [STEM, [0, 0, 0.4, 0.24, 0, 0.48, 0.4, 1]],
    [STEM, [-0.24, 0.32, 0.24, 0.62]],
    [STEM, [0.4, 0, 0.4, 1], [0, 0.32, 0.4, 0.6]],
    [STEM, [-0.24, 0.3, 0, 0, 0.24, 0.3]],
];

/** Lines of runes drawn stroke by stroke (no font has to be there), already out of focus: the blur is the shadow of
 * strokes drawn off the canvas, which every browser blurs. Tiles. */
function runeTexture() {
    const S = 1024;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, S, S);
    ctx.lineCap = "round";
    ctx.strokeStyle = ctx.shadowColor = "#fff";
    ctx.shadowOffsetX = S * 2;
    // x, y, letter height, letters, blur
    const lines = [
        [70, 90, 46, 9, 9], [610, 190, 30, 12, 6], [150, 330, 28, 7, 7], [520, 420, 56, 7, 12],
        [60, 560, 34, 11, 7], [680, 620, 38, 6, 9], [240, 760, 52, 8, 11], [590, 880, 30, 11, 6],
    ] as const;
    lines.forEach(([x, y, h, n, blur], l) => {
        ctx.shadowBlur = blur;
        ctx.lineWidth = h * 0.13;
        for (let i = 0; i < n; i++) {
            if (hash(i, l, 3) < 0.14) continue; // a gap between words
            const gx = x + i * h * 0.78 - S * 2;
            ctx.beginPath();
            for (const stroke of RUNES[Math.floor(hash(i, l, 1) * RUNES.length)]!)
                for (let p = 0; p < stroke.length; p += 2) ctx[p ? "lineTo" : "moveTo"](gx + stroke[p]! * h, y + stroke[p + 1]! * h);
            ctx.stroke();
        }
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
}

/**
 * The void the stations after the keep stand in, drawn in screen space behind everything, after igloo.inc's: wide soft
 * pools of light and shade with a paler corner up to the right, thin smoke drawn out along a slow current, lines of
 * runes hanging far out of focus at two depths, and a fine grid of points. Everything moves with time and with
 * `uProgress` (the path), the nearer the faster. Show `group` only while a station after the keep is being drawn.
 */
export function voidBackground() {
    // The haze is all soft shapes and the dearest thing on the screen to work out: drawn once a frame at a quarter of the
    // size (draw), then stretched, with only the grid of points and the grain laid over it at full size.
    const haze = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const uniforms = {
        tHaze: { value: haze.texture },
        tRunes: { value: runeTexture() },
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uAspect: { value: 1 },
        uC1: { value: new THREE.Color(0x464d5b) },
        uC2: { value: new THREE.Color(0x68707f) },
        uC3: { value: new THREE.Color(0x798192) },
    };
    const group = new THREE.Group();

    const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
    const quad = new FullScreenQuad(
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader,
            fragmentShader: /* glsl */ `
uniform sampler2D tRunes;
uniform float uTime;
uniform float uProgress;
uniform float uAspect;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
varying vec2 vUv;
${COMMON}
// Smooth to the second derivative: stretched this wide, anything less shows its cells.
float vn(vec2 p) {
    vec2 i = floor(p), f = p - i;
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fb(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int k = 0; k < 3; k++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; }
    return s;
}
void main() {
    vec2 s = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
    float t = uTime * 0.03;
    // The pools of light and shade: wide, slow, carried up by the scroll.
    vec2 a = s * 1.05 + vec2(t, -uProgress * 0.9);
    float pool = vn(a + vec2(0.0, t * 0.6)) * 0.65 + vn(a * 1.9 + vec2(7.3 - t, 2.1)) * 0.35;
    float light = smoothstep(0.22, 0.78, pool);
    vec3 c = mix(uC1, uC2, light);
    // The paler corner, where the light comes from.
    float corner = smoothstep(1.25, 0.0, distance(vUv, vec2(1.04, 1.02)));
    c = mix(c, uC3, corner * corner * (0.45 + 0.25 * light));
    // Smoke: noise drawn out along a current that itself bends.
    vec2 q = s * 1.3 + vec2(0.0, -uProgress * 1.3);
    q += 0.5 * vec2(vn(q * 0.8 + t * 1.5), vn(q * 0.8 + 9.0 - t));
    q = mat2(0.83, 0.56, -0.56, 0.83) * q;
    float smoke = fb(vec2(q.x * 0.8 - t * 2.0, q.y * 3.4 + t));
    smoke *= smoothstep(0.25, 0.85, vn(q * 1.1 + 4.0 + t));
    c += vec3(0.95, 0.98, 1.05) * smoothstep(0.2, 0.8, smoke) * 0.18 * (1.0 - corner * 0.6);
    // Runes far out of focus, at two depths, let through only here and there.
    float veil = smoothstep(0.45, 0.75, vn(s * 2.1 + vec2(-t * 1.4, -uProgress * 1.6)));
    float far = texture2D(tRunes, s * 0.75 + vec2(t * 0.12, -uProgress * 0.8)).r;
    float close = texture2D(tRunes, s * 0.42 + vec2(0.37 - t * 0.2, 0.2 - uProgress * 1.25)).r;
    c += (far * 0.07 + close * 0.1) * veil;
    gl_FragColor = vec4(c, 1.0);
}`,
            depthTest: false,
            depthWrite: false,
        }),
    );
    const bg = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.ShaderMaterial({
            uniforms,
            vertexShader,
            fragmentShader: /* glsl */ `
uniform sampler2D tHaze;
uniform float uTime;
uniform float uProgress;
uniform float uAspect;
varying vec2 vUv;
${COMMON}
void main() {
    vec2 s = vec2((vUv.x - 0.5) * uAspect, vUv.y - 0.5);
    vec3 c = texture2D(tHaze, vUv).rgb;
    // The grid of points.
    vec2 du = s * 14.0 + vec2(0.0, -uProgress * 12.0);
    float rr = length(fract(du) - 0.5);
    float aa = fwidth(du.x);
    float dots = 1.0 - smoothstep(0.018, 0.018 + aa * 1.2, rr);
    c += dots * (1.0 - abs(fract(h21(floor(du)) + uTime * 0.08) - 0.5) * 2.0) * 0.17;
    // A fine grain: over gradients this wide a screen shows steps.
    c += (ign(gl_FragCoord.xy + fract(uTime) * 60.0) - 0.5) * 0.014;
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

    return {
        group,
        uniforms,
        setSize: (w: number, h: number) => haze.setSize(Math.ceil(w / 4), Math.ceil(h / 4)),
        /** The haze for this frame; before the scene is drawn, and only while the void is in view. */
        draw: (renderer: THREE.WebGLRenderer) => {
            renderer.setRenderTarget(haze);
            quad.render(renderer);
            renderer.setRenderTarget(null);
        },
        dispose: () => {
            haze.dispose();
            (quad.material as THREE.Material).dispose();
            quad.dispose();
        },
    };
}
