import * as THREE from "three";
import { hash } from "../kit";

/*
 * What the tome station draws with besides its meshes: each piece's emblem as line segments, the inked page and page
 * edge textures, and the shape of a page part way through being turned.
 */

/** x0, y0, x1, y1, ... pairs of points making segments, about the emblem's centre, roughly -1..1. */
export type Seg = number[];

const poly = (out: Seg, p: number[]) => {
    for (let k = 0; k + 3 < p.length; k += 2) out.push(p[k]!, p[k + 1]!, p[k + 2]!, p[k + 3]!);
};
const arc = (out: Seg, cx: number, cy: number, r: number, a0: number, a1: number, n: number) => {
    for (let k = 0; k < n; k++) {
        const u = a0 + ((a1 - a0) * k) / n;
        const v = a0 + ((a1 - a0) * (k + 1)) / n;
        out.push(cx + Math.cos(u) * r, cy + Math.sin(u) * r, cx + Math.cos(v) * r, cy + Math.sin(v) * r);
    }
};
/** Long segments cut short, so every rising line of script carries about the same length of the emblem. */
const split = (s: Seg, max: number): Seg => {
    const out: Seg = [];
    for (let k = 0; k < s.length; k += 4) {
        const [x0, y0, x1, y1] = [s[k]!, s[k + 1]!, s[k + 2]!, s[k + 3]!];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / max));
        for (let i = 0; i < n; i++)
            out.push(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n, y0 + ((y1 - y0) * (i + 1)) / n);
    }
    return out;
};

/** Seed 1, the LoRa alert thesis: a pulse between radio waves. Seed 2, the privacy essay: a keyhole in an arched door. */
export function emblemOf(seed: number): Seg {
    const s: Seg = [];
    if (seed === 2) {
        poly(s, [-0.55, 0.15, -0.55, -0.95, 0.55, -0.95, 0.55, 0.15]);
        arc(s, 0, 0.15, 0.55, 0, Math.PI, 7);
        arc(s, 0, 0.0, 0.17, -Math.PI * 0.3, Math.PI * 1.3, 7);
        poly(s, [-0.1, -0.12, -0.17, -0.55, 0.17, -0.55, 0.1, -0.12]);
    } else {
        poly(s, [-1, -0.05, -0.42, -0.05, -0.28, 0.2, -0.12, -0.55, 0.06, 0.75, 0.22, -0.25, 0.34, -0.05, 1, -0.05]);
        for (const r of [0.55, 0.8]) {
            arc(s, 0, -0.05, r, Math.PI * 0.62, Math.PI * 0.9, 3);
            arc(s, 0, -0.05, r, Math.PI * 0.1, Math.PI * 0.38, 3);
        }
    }
    return split(s, 0.22);
}

/** Parchment written in rows of a brown hand; `mark` puts the emblem on it in red, as a frontispiece. */
export function pageTexture(seed: number, mark: Seg | null) {
    const S = 256;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#d8cbab";
    ctx.fillRect(0, 0, S, S);
    // Foxing: a few faint stains, so the page is old and not printed.
    for (let i = 0; i < 14; i++) {
        ctx.fillStyle = `rgba(120,90,50,${0.03 + hash(i, seed, 9) * 0.05})`;
        ctx.beginPath();
        ctx.arc(hash(i, seed, 1) * S, hash(i, seed, 2) * S, 6 + hash(i, seed, 3) * 30, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.strokeStyle = "rgba(58,36,22,0.82)";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    const top = mark ? 150 : 22;
    for (let row = 0; top + row * 11 < S - 18; row++) {
        const y = top + row * 11;
        let x = 22 + (row === 0 ? 14 : 0);
        const end = S - 22 - hash(row, seed, 4) * (row % 7 === 6 ? 120 : 14);
        // Words: short runs of a wavy stroke with gaps between, so it reads as a hand at a distance.
        while (x < end) {
            const w = Math.min(end - x, 10 + hash(x, row, seed) * 26);
            ctx.beginPath();
            for (let u = 0; u <= w; u += 2) ctx.lineTo(x + u, y + Math.sin((x + u) * 0.9 + row) * 1.6);
            ctx.stroke();
            x += w + 5;
        }
    }
    if (mark) {
        ctx.strokeStyle = "rgba(128,30,22,0.9)";
        ctx.lineWidth = 3;
        for (let k = 0; k < mark.length; k += 4) {
            ctx.beginPath();
            ctx.moveTo(S / 2 + mark[k]! * 60, 78 - mark[k + 1]! * 60);
            ctx.lineTo(S / 2 + mark[k + 2]! * 60, 78 - mark[k + 3]! * 60);
            ctx.stroke();
        }
    } else {
        // A red initial at the head of the page.
        ctx.fillStyle = "rgba(128,30,22,0.85)";
        ctx.fillRect(22, 14, 11, 14);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

/** The fore-edge of a block of pages: fine lines of paper, a little uneven. */
export function edgeTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 64;
    const ctx = canvas.getContext("2d")!;
    for (let y = 0; y < 64; y++) {
        const v = 196 + Math.round(hash(y, 3) * 30);
        ctx.fillStyle = `rgb(${v},${v - 12},${v - 36})`;
        ctx.fillRect(0, y, 8, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

export const PAGE_N = 16; // segments from spine to fore-edge
export const PAGE_M = 4; // segments from head to tail

/**
 * Lays a page (a PlaneGeometry of PAGE_N x PAGE_M segments) out from the spine along its turning curve. `a` is how
 * far over it is (0 lying right, PI lying left) and `p` how far through its turn: mid-turn the fore-edge trails behind
 * the spine and the lower corner leads, so the page bends as paper does instead of flipping like a board. `lift` raises
 * the fore-edge a little (the draught over the next page).
 */
export function bendPage(geo: THREE.BufferGeometry, a: number, p: number, lift: number, len: number, depth: number, base: number) {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const du = len / PAGE_N;
    const mid = Math.sin(Math.PI * p);
    const curl = Math.cos(a) * 0.3;
    for (let iy = 0; iy <= PAGE_M; iy++) {
        const tz = iy / PAGE_M - 0.5;
        const z = tz * depth;
        let x = 0;
        let y = base;
        for (let ix = 0; ix <= PAGE_N; ix++) {
            pos.setXYZ(iy * (PAGE_N + 1) + ix, x, y, z);
            const k = (ix + 0.5) / PAGE_N;
            const th = a + curl * (1 - k) ** 3 - mid * 0.95 * k ** 1.3 + mid * 0.7 * tz * k + lift * k * k;
            x += Math.cos(th) * du;
            y += Math.sin(th) * du;
        }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
}

/* ------------------------------------------------------------------ igloo's techniques, in our own code */

/**
 * `n` points along the emblem in stroke order (so a run of them draws one stroke), spread a little across and in
 * depth so the strokes read as a body of light, not a hairline. Returns x, y, z triples about the emblem's centre.
 */
export function emblemPoints(seg: Seg, n: number, seed: number) {
    const lens: number[] = [];
    let total = 0;
    for (let k = 0; k < seg.length; k += 4) {
        const l = Math.hypot(seg[k + 2]! - seg[k]!, seg[k + 3]! - seg[k + 1]!);
        lens.push(l);
        total += l;
    }
    const out = new Float32Array(n * 3);
    let si = 0;
    let acc = 0;
    for (let i = 0; i < n; i++) {
        const d = ((i + 0.5) / n) * total;
        while (si < lens.length - 1 && acc + lens[si]! < d) acc += lens[si++]!;
        const l = Math.max(1e-6, lens[si]!);
        const f = (d - acc) / l;
        const k = si * 4;
        const dx = seg[k + 2]! - seg[k]!;
        const dy = seg[k + 3]! - seg[k + 1]!;
        const across = (hash(i, seed, 80) - 0.5) * 0.07;
        out[i * 3] = seg[k]! + dx * f - (dy / l) * across;
        out[i * 3 + 1] = seg[k + 1]! + dy * f + (dx / l) * across;
        out[i * 3 + 2] = (hash(i, seed, 81) - 0.5) * 0.06;
    }
    return out;
}

/** Where the ink is on a page texture's canvas: the (u, v) of every dark texel, v up as on the page. */
export function inkSamples(tex: THREE.CanvasTexture) {
    const canvas = tex.image as HTMLCanvasElement;
    const S = canvas.width;
    const data = canvas.getContext("2d")!.getImageData(0, 0, S, canvas.height).data;
    const uv: number[] = [];
    for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < S; x++) if (data[(y * S + x) * 4]! < 150) uv.push(x / S, 1 - y / canvas.height);
    return uv;
}

/**
 * Paper whose ink comes and goes as igloo's words do: a sweep runs down the page, row by row with a little stagger,
 * and while a word is part way in it shows a shuffled neighbour (the texture shifted by whole word widths, stepping
 * as it settles). `reveal.x` is the face that looks up while the leaf lies on the right, `reveal.y` the other face.
 */
export function revealPaper(map: THREE.Texture, bump: THREE.Texture) {
    const reveal = new THREE.Vector2(1, 0);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 1, bumpMap: bump, bumpScale: 0.4, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.uReveal = { value: reveal };
        sh.uniforms.uPaper = { value: new THREE.Color(0xd8cbab) };
        sh.fragmentShader =
            "uniform vec2 uReveal;\nuniform vec3 uPaper;\n" +
            sh.fragmentShader.replace(
                "#include <map_fragment>",
                `#ifdef USE_MAP
                    float rv = gl_FrontFacing ? uReveal.x : uReveal.y;
                    float row = floor(vMapUv.y * 23.0);
                    float lag = fract(sin(row * 12.9898) * 43758.5453);
                    float tr = clamp((rv * 1.5 - ((1.0 - vMapUv.y) * 0.78 + vMapUv.x * 0.17 + lag * 0.05)) / 0.5, 0.0, 1.0);
                    float shuffle = mod(floor((1.0 - tr) * 5.753), 8.0) * 0.071;
                    vec4 ink = texture2D(map, vec2(fract(vMapUv.x + shuffle), vMapUv.y));
                    diffuseColor.rgb *= mix(uPaper, ink.rgb, tr);
                #endif`,
            );
    };
    mat.customProgramCacheKey = () => "tome-reveal-paper";
    return { mat, reveal };
}

/**
 * Hewn stone whose seams glow blue-white, as igloo's blocks do: light gathers where two faces of a block meet, runs
 * slowly across the lectern, and flares on the blocks the pointer lifts (the kit brightens a lifted block's instance
 * colour, which the shader reads back as how far it is lifted).
 */
export function seamStone(base: THREE.MeshStandardMaterial) {
    const mat = base.clone();
    const time = { value: 0 };
    mat.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = time;
        sh.vertexShader =
            "varying vec3 vBox;\nvarying float vRun;\n" +
            sh.vertexShader.replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
                vBox = position;
                #ifdef USE_INSTANCING
                    vRun = (instanceMatrix * vec4(position, 1.0)).x;
                #else
                    vRun = position.x;
                #endif`,
            );
        sh.fragmentShader =
            "uniform float uTime;\nvarying vec3 vBox;\nvarying float vRun;\n" +
            sh.fragmentShader.replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
                vec3 near = smoothstep(0.8, 0.98, abs(vBox) * 2.0);
                float seam = max(max(near.x * near.y, near.y * near.z), near.x * near.z);
                float run = pow(sin(vRun * 1.6 - uTime * 1.1) * 0.5 + 0.5, 6.0) * 0.5;
                #ifdef USE_COLOR
                    float lifted = smoothstep(1.2, 2.3, vColor.r);
                #else
                    float lifted = 0.0;
                #endif
                totalEmissiveRadiance += vec3(0.55, 0.72, 1.0) * (seam * (0.1 + run + lifted * 2.4) + lifted * 0.12);`,
            );
    };
    mat.customProgramCacheKey = () => "tome-seam-stone";
    return { mat, time };
}

/**
 * Points drawn as little lit spheres (igloo's particle clouds): a normal from the point's own square, a light ramp from
 * dark to light, and the fast ones flashing toward a bright tint. Attributes: aSize (world diameter, 0 hides it) and
 * aSpeed (metres a second).
 */
export function litPoints(dark: THREE.Color, light: THREE.Color, fast: THREE.Color) {
    const scale = { value: 400 };
    const mat = new THREE.ShaderMaterial({
        uniforms: { uScale: scale, uDark: { value: dark }, uLight: { value: light }, uFast: { value: fast } },
        vertexShader: `
            attribute float aSize;
            attribute float aSpeed;
            uniform float uScale;
            varying float vFast;
            void main() {
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mv;
                gl_PointSize = aSize * uScale * projectionMatrix[1][1] / max(0.1, -mv.z);
                vFast = clamp((aSpeed - 0.5) / 1.6, 0.0, 1.0);
                vFast *= vFast;
            }`,
        fragmentShader: `
            uniform vec3 uDark;
            uniform vec3 uLight;
            uniform vec3 uFast;
            varying float vFast;
            void main() {
                vec2 p = gl_PointCoord * 2.0 - 1.0;
                float r2 = dot(p, p);
                if (r2 > 1.0) discard;
                vec3 n = vec3(p.x, -p.y, sqrt(1.0 - r2));
                float ramp = max(0.0, dot(n, normalize(vec3(-0.4, 0.7, 0.6))));
                gl_FragColor = vec4(mix(mix(uDark, uLight, ramp), uFast, vFast), 1.0);
                #include <colorspace_fragment>
            }`,
    });
    return { mat, scale };
}

/**
 * Phrases written once, blurred, into one atlas (the blur is the shadow of text drawn far off the canvas, which every
 * browser blurs, unlike ctx.filter). Returns the texture and each phrase's place in it and its aspect.
 */
export function blurredAtlas(phrases: string[]) {
    const W = 512;
    const R = 72;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = R * phrases.length;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "italic 600 40px Georgia, serif";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetX = 4000;
    ctx.fillStyle = "#ffffff";
    const rows = phrases.map((t, i) => {
        const w = Math.min(W - 24, ctx.measureText(t).width + 24);
        ctx.fillText(t, 12 - 4000, R * i + R / 2, W - 24);
        return { v0: 1 - (R * (i + 1)) / canvas.height, v1: 1 - (R * i) / canvas.height, u1: w / W, aspect: w / R };
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { tex, rows };
}
