import * as THREE from "three";
import { hash } from "../kit";

/*
 * The pieces of the certificates' pillar (certs.ts) that are shaders and canvases rather than choreography: the cold
 * edge glow, the parchment card for a certificate without a picture, and the hover's "+" markers and numerals, after
 * igloo.inc's (rotating "+" markers, blue-white emission on lifted pieces), re-made here.
 */

export const OPEN_W = 1.4; // the frame's opening, landscape, as most certificates are
export const OPEN_H = 1.0;
export const BORDER = 0.13;

/** A JSON array from a data attribute, or [] when it is missing or not an array of strings. */
export function parseList(raw: string | undefined): string[] {
    try {
        const v: unknown = JSON.parse(raw ?? "[]");
        return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : "")) : [];
    } catch {
        return [];
    }
}

/**
 * A material that glows blue-white all over by how much each instance is lit: the per-instance `aGlow` the station
 * writes every frame (igloo's cold emission on lifted pieces).
 */
export function withGlow(mat: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry, count: number) {
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
    geo.setAttribute("aGlow", glow);
    mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", "#include <common>\nattribute float aGlow;\nvarying float vGlow;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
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
