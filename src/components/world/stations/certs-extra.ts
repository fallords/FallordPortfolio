import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash, noise2, noiseTexture, clamp01 } from "../kit";

/*
 * The pieces of the gallery of certificates (certs.ts) that are shapes, shaders and canvases rather than
 * choreography: the carved oak frame with its gilt fillet, the wax seal and ribbons, the cold edge glow, the
 * parchment card for a certificate without a picture, the smoke ribbons, the lit-sphere motes and the hover's "+"
 * markers and numerals. The techniques follow igloo.inc's (lit-sphere points, three-octave scrolling smoke, rotating
 * "+" markers, blue-white emission on lifted pieces), re-made here.
 */

export const OPEN_W = 1.4; // the frame's opening, landscape, as most certificates are
export const OPEN_H = 1.0;
export const BORDER = 0.13;
export const SEAL = 0.075; // a seal's radius

/** A JSON array from a data attribute, or [] when it is missing or not an array of strings. */
export function parseList(raw: string | undefined): string[] {
    try {
        const v: unknown = JSON.parse(raw ?? "[]");
        return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : "")) : [];
    } catch {
        return [];
    }
}

const rect = (w: number, h: number, path: THREE.Path | THREE.Shape) => {
    path.moveTo(-w / 2, -h / 2);
    path.lineTo(w / 2, -h / 2);
    path.lineTo(w / 2, h / 2);
    path.lineTo(-w / 2, h / 2);
    path.lineTo(-w / 2, -h / 2);
    return path;
};

/** A ring of width b round a w x h opening, extruded d deep and centred on z = 0, its edges bevelled. */
function ring(w: number, h: number, b: number, d: number, bevel: number) {
    const s = rect(w + 2 * b, h + 2 * b, new THREE.Shape()) as THREE.Shape;
    s.holes.push(rect(w, h, new THREE.Path()));
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 1 });
    return g.translate(0, 0, -d / 2);
}

/** The carved frame: a thick bevelled moulding with a square boss at each corner, as on old oak panelling. */
export function frameGeometry() {
    const parts: THREE.BufferGeometry[] = [ring(OPEN_W, OPEN_H, BORDER, 0.05, 0.022)];
    for (const sx of [-1, 1])
        for (const sy of [-1, 1])
            parts.push(
                new THREE.BoxGeometry(BORDER * 1.5, BORDER * 1.5, 0.1)
                    .rotateZ(Math.PI / 4)
                    .translate(sx * (OPEN_W / 2 + BORDER / 2), sy * (OPEN_H / 2 + BORDER / 2), 0.02)
                    .toNonIndexed(),
            );
    return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

/** The thin gilt fillet just inside the moulding. `aRim` is 1 all over, so the whole fillet takes the edge glow. */
export function giltGeometry() {
    const g = ring(OPEN_W - 0.02, OPEN_H - 0.02, 0.035, 0.012, 0).translate(0, 0, 0.05);
    g.setAttribute("aRim", new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count).fill(1), 1));
    return g;
}

/** A wax seal facing +z: a thick disc with a poured, uneven rim, a raised ring and a boss. `aRim` marks the rim. */
export function sealGeometry() {
    const H = 0.032;
    const E = 0.007 / H;
    const prof = [
        [0, 0], [1.02, 0], [1.05, 0.35], [0.98, 0.8], [0.86, 1], [0.72, 1], [0.69, 1 + E], [0.56, 1 + E],
        [0.53, 1], [0.26, 1], [0.22, 1 + E * 1.3], [0, 1 + E * 1.3],
    ].map(([r, y]) => new THREE.Vector2(r! * SEAL, y! * H));
    const g = new THREE.LatheGeometry(prof, 40);
    const p = g.attributes.position as THREE.BufferAttribute;
    const rim = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const r = Math.hypot(x, z);
        rim[i] = clamp01((r / SEAL - 0.75) / 0.3);
        if (r < SEAL * 0.8) continue;
        // Poured wax never sets round: the rim swells and dips with noise read round the circle, so the seam matches.
        const a = Math.atan2(z, x);
        const k = 1 + (noise2(Math.cos(a) * 2.2 + 3, Math.sin(a) * 2.2 + 3, 9) - 0.5) * 0.4 * ((r - SEAL * 0.8) / (SEAL * 0.25));
        p.setX(i, x * k);
        p.setZ(i, z * k);
    }
    g.setAttribute("aRim", new THREE.BufferAttribute(rim, 1));
    g.computeVertexNormals();
    return g.rotateX(Math.PI / 2);
}

/** Two ribbon tails hanging from under a seal, splayed a little. */
export function ribbonGeometry() {
    const tail = (side: number) => new THREE.BoxGeometry(0.028, 0.2, 0.004).translate(0, -0.1, 0).rotateZ(side * 0.22).translate(side * 0.012, 0, 0);
    return mergeGeometries([tail(-1), tail(1)])!;
}

/**
 * A material that glows blue-white where the geometry's `aRim` says, by how much each instance is lit: the
 * per-instance `aGlow` the station writes every frame (igloo's cold emission on lifted pieces).
 */
export function withGlow(mat: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry, count: number) {
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    geo.setAttribute("aGlow", glow);
    mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", "#include <common>\nattribute float aRim;\nattribute float aGlow;\nvarying float vGlow;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aRim * aRim * aGlow;");
        sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying float vGlow;")
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.5, 0.7, 1.0) * vGlow;");
    };
    return glow;
}

/** The certificate's own picture, a little parchment-tinted and darkened toward its edges, as under old glass. */
export function imageMaterial(map: THREE.Texture) {
    const mat = new THREE.MeshStandardMaterial({ map, color: 0xf6ecd8, roughness: 0.75 });
    mat.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace(
            "#include <map_fragment>",
            "#include <map_fragment>\nvec2 vq = (vMapUv - 0.5) * vec2(1.0, 1.25);\ndiffuseColor.rgb *= 1.0 - smoothstep(0.3, 0.72, length(vq)) * 0.4;",
        );
    };
    return mat;
}

/** A parchment card with the certificate's name in serif, for one with no picture (and until a picture loads). */
export function nameCard(name: string, i: number) {
    const W = 700;
    const H = 500;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    const g = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 420);
    g.addColorStop(0, "#f3e9d2");
    g.addColorStop(1, "#d9c7a0");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // Foxing: faint brown spots, as old paper takes.
    for (let k = 0; k < 40; k++) {
        ctx.fillStyle = `rgba(120,80,40,${(0.03 + hash(k, i, 1) * 0.05).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(hash(k, i, 2) * W, hash(k, i, 3) * H, 4 + hash(k, i, 4) * 18, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.strokeStyle = "#5a3d22";
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 28, W - 56, H - 56);
    ctx.lineWidth = 1;
    ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.fillStyle = "#4a3220";
    ctx.textAlign = "center";
    ctx.font = "600 22px Georgia, serif";
    ctx.fillText("C E R T I F I C A T E", W / 2, 110);
    ctx.font = "italic 42px Georgia, serif";
    const words = (name || "Certificate").split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
        const next = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(next).width > W - 140 && cur) {
            lines.push(cur);
            cur = w;
        } else cur = next;
    }
    lines.push(cur);
    lines.slice(0, 4).forEach((ln, k) => ctx.fillText(ln, W / 2, H / 2 + (k - (Math.min(lines.length, 4) - 1) / 2) * 52 + 14));
    ctx.font = "18px Georgia, serif";
    ctx.fillText("~ sealed in the archive ~", W / 2, H - 80);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

/**
 * Smoke drifting through the gallery: three helical ribbons in one mesh, their alpha the product of one noise texture
 * read three times at different scales and drift (igloo's smoke), faded at the ribbon's edges and near the camera.
 */
export function smokeRibbons() {
    const SEG = 90;
    const parts: THREE.BufferGeometry[] = [];
    for (let r = 0; r < 3; r++) {
        const pos: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        for (let j = 0; j <= SEG; j++) {
            const f = j / SEG;
            const a = f * Math.PI * 2 * 1.3 + r * 2.1;
            const rad = 1.4 + Math.sin(a * 2 + r) * 0.3;
            const yc = -2.2 + f * 4.4 + r * 0.25;
            const x = Math.sin(a) * rad;
            const z = Math.cos(a) * rad - 0.3;
            const w = 0.3 + hash(r, 5) * 0.2;
            pos.push(x, yc - w, z, x, yc + w, z);
            uv.push(f, 0, f, 1);
            if (j < SEG) {
                const b = j * 2;
                idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        parts.push(g);
    }
    const uniforms = { tN: { value: noiseTexture(128, 4, 4, 31) }, uTime: { value: 0 }, uFade: { value: 0.5 } };
    const mesh = new THREE.Mesh(
        mergeGeometries(parts)!,
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            vertexShader: /* glsl */ `
varying vec2 vUv;
varying float vDepth;
void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
}`,
            fragmentShader: /* glsl */ `
uniform sampler2D tN;
uniform float uTime;
uniform float uFade;
varying vec2 vUv;
varying float vDepth;
void main() {
    vec2 uv = vUv * vec2(3.0, 0.5);
    float t = uTime * 0.15;
    float v = texture2D(tN, uv * 3.0 + vec2(-t, t * 0.7)).r;
    v *= texture2D(tN, uv * 4.0 + vec2(t * 0.6, -t * 0.4)).r;
    v *= texture2D(tN, uv * 6.0 + vec2(-t * 0.3, -t * 0.8)).r;
    v *= smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
    v *= smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
    v *= smoothstep(0.8, 2.5, vDepth);
    float a = min(1.0, pow(v * 2.75, 3.0)) * uFade;
    gl_FragColor = vec4(0.85, 0.9, 1.0, a);
}`,
        }),
    );
    mesh.frustumCulled = false;
    return { mesh, uniforms };
}

/**
 * Motes rising from a seal: points drawn as small lit spheres (grey in shadow, white where lit, as igloo's particle
 * cloud), each on its own loop worked out in the shader, so they cost the CPU nothing.
 */
export function sealMotes(count: number) {
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) seed.set([hash(i, 91), hash(i, 92), hash(i, 93), hash(i, 94)], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    const uniforms = { uOrigin: { value: new THREE.Vector3() }, uTime: { value: 0 }, uStrength: { value: 0 }, uSize: { value: 22 } };
    const points = new THREE.Points(
        g,
        new THREE.ShaderMaterial({
            uniforms,
            transparent: true,
            depthWrite: false,
            vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform vec3 uOrigin;
uniform float uTime;
uniform float uStrength;
uniform float uSize;
varying float vAlpha;
void main() {
    float age = fract(uTime * 0.3 * (0.6 + aSeed.w) + aSeed.x);
    vec3 p = uOrigin + vec3((aSeed.y - 0.5) * 0.6 * age + sin(uTime * 1.3 + aSeed.x * 20.0) * 0.04 * age, age * 1.2, (aSeed.z - 0.5) * 0.5 * age);
    vAlpha = uStrength * smoothstep(0.0, 0.06, age) * (1.0 - age);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = uSize * (0.5 + aSeed.w) * step(0.001, vAlpha) / -mv.z;
    gl_Position = projectionMatrix * mv;
}`,
            fragmentShader: /* glsl */ `
varying float vAlpha;
void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(uv, uv);
    if (r2 > 1.0) discard;
    vec3 n = vec3(uv.x, -uv.y, sqrt(1.0 - r2));
    float ramp = max(0.0, dot(normalize(vec3(0.4, 0.8, 0.5)), n));
    gl_FragColor = vec4(mix(vec3(0.52, 0.56, 0.64), vec3(1.0, 0.98, 0.95), ramp), vAlpha);
}`,
        }),
    );
    points.frustumCulled = false;
    return { points, uniforms };
}

/** Thin "+" markers that scale and rotate into place (igloo's hover markers). */
export function plusMarkers(count: number) {
    const g = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    const show = new THREE.BufferAttribute(new Float32Array(count), 1);
    g.setAttribute("position", pos);
    g.setAttribute("aShow", show);
    const points = new THREE.Points(
        g,
        new THREE.ShaderMaterial({
            uniforms: { uSize: { value: 140 } },
            transparent: true,
            depthWrite: false,
            vertexShader: /* glsl */ `
attribute float aShow;
uniform float uSize;
varying float vShow;
void main() {
    vShow = aShow;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * aShow / -mv.z;
    gl_Position = projectionMatrix * mv;
}`,
            fragmentShader: /* glsl */ `
varying float vShow;
void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float a = mix(1.3, 0.0, vShow);
    uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv;
    float plus = 1.0 - step(0.05, abs(uv.x)) * step(0.05, abs(uv.y));
    plus *= step(max(abs(uv.x), abs(uv.y)), 0.45);
    if (plus < 0.5) discard;
    gl_FragColor = vec4(0.85, 0.92, 1.0, vShow);
}`,
        }),
    );
    points.frustumCulled = false;
    return { points, pos, show };
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI"];

/** A certificate's number in roman numerals, a small label that fades in beside its frame on hover. */
export function numeral(i: number) {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "600 36px Georgia, serif";
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.fillText(ROMAN[i] ?? String(i + 1), 6, 34);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), color: 0xdce9ff, transparent: true, opacity: 0, depthWrite: false }));
    s.scale.set(0.24, 0.12, 1);
    s.center.set(0, 0.5);
    s.visible = false;
    return s;
}
