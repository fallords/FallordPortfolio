import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { hash, noise2 } from "./kit";
import { stoneMaps } from "./dais";

/*
 * Large cut stones with worn, chipped edges and a thin gap between one and the next, where a cold light shows, as in
 * igloo.inc's blocks: the banners' pier (pier) and the certificates' pillar (course).
 */

type Stone = {
    w: number; h: number; d: number; // before bending: across, up, deep (its face toward +z)
    x?: number; y: number; z?: number;
    /** Bent round the axis into a drum's sector: the radius of its face, and the angle of its middle. */
    r?: number; a?: number;
    /** How much it gives when lifted (`uLift` or `aFront`). */
    give?: number;
    /** A broken top: how far it is eaten down, unevenly. */
    broken?: number;
};

/** Where the grid's lines run along a side of length L: close together near the ends, where the edge is worn. */
function lines(L: number, fine: number) {
    const ends = [0, 0.012, 0.028, 0.05, 0.085];
    const n = Math.max(1, Math.round((L - 0.17) / fine));
    const out = [...ends];
    for (let i = 1; i < n; i++) out.push(0.085 + ((L - 0.17) * i) / n);
    return [...out, ...ends.map((e) => L - e).reverse()].map((v) => v - L / 2);
}

function hewn(s: Stone, seed: number, fine: number) {
    const half = [s.w / 2, s.h / 2, s.d / 2] as const;
    const pos: number[] = [];
    const uv: number[] = [];
    const tint: number[] = []; // tone, edge, joint
    const give: number[] = [];
    const idx: number[] = [];
    const tone = 0.74 + hash(seed, 3) * 0.42;
    const a = s.a ?? 0;
    const dir = s.r ? [Math.sin(a), 0, Math.cos(a)] : [0, 0, 1];
    const axes = [lines(s.w, fine), lines(s.h, fine), lines(s.d, fine)];
    const nz = (x: number, y: number, z: number, f: number) => noise2(x * f + z * f * 0.7 + seed * 7.1, y * f - z * f * 0.6 + seed * 3.3, seed);
    for (const [u, v, n, sg] of [[0, 1, 2, 1], [0, 1, 2, -1], [2, 1, 0, 1], [2, 1, 0, -1], [0, 2, 1, 1], [0, 2, 1, -1]] as const) {
        const us = axes[u]!;
        const vs = axes[v]!;
        const base = pos.length / 3;
        for (const q of vs)
            for (const t of us) {
                const p = [0, 0, 0];
                p[u] = t;
                p[v] = q;
                p[n] = half[n]! * sg;
                // Rounded at the edges, by a radius that swells here and there into a chip.
                const c = nz(p[0]!, p[1]!, p[2]!, 5.5);
                const r = 0.016 + 0.07 * Math.max(0, c - 0.62) / 0.38 + 0.012 * nz(p[0]!, p[1]!, p[2]!, 17);
                const k = p.map((e, i) => Math.max(-half[i]! + r, Math.min(half[i]! - r, e)));
                const o = p.map((e, i) => e - k[i]!);
                const L = Math.hypot(...o) || 1;
                // And dressed by hand: never quite flat.
                const rough = (nz(p[0]!, p[1]!, p[2]!, 3) - 0.5) * 0.02 + (nz(p[0]!, p[1]!, p[2]!, 11) - 0.5) * 0.008;
                const e = k.map((b, i) => b + (o[i]! / L) * (r + rough));
                if (s.broken) {
                    const eat = s.broken * (0.25 + 0.75 * nz(p[0]!, 0, p[2]!, 2.6)) + 0.05 * nz(p[0]!, 1, p[2]!, 12);
                    e[1] = Math.min(e[1]!, half[1]! - eat);
                }
                const edge = 1 - Math.min(1, [0, 1, 2].filter((i) => i !== n).map((i) => half[i]! - Math.abs(p[i]!)).reduce((m, d) => Math.min(m, d), 9) / 0.07);
                let X = e[0]! + (s.x ?? 0);
                let Z = e[2]! + (s.z ?? 0);
                if (s.r) {
                    const an = a + e[0]! / s.r;
                    const R = s.r - half[2]! + e[2]!;
                    X = Math.sin(an) * R;
                    Z = Math.cos(an) * R;
                }
                pos.push(X, e[1]! + s.y, Z);
                uv.push((p[u]! + hash(seed, 1) * 3) * 0.62, (p[v]! + hash(seed, 2) * 3) * 0.62);
                tint.push(tone, edge, n === 2 && sg > 0 ? 0 : 1);
                give.push(dir[0]! * (s.give ?? 0), 0, dir[2]! * (s.give ?? 0));
            }
        const W = us.length;
        const flip = (n === 2) === (sg > 0); // which way round each side's quads face out
        for (let j = 0; j + 1 < vs.length; j++)
            for (let i = 0; i + 1 < W; i++) {
                const o = base + j * W + i;
                if (flip) idx.push(o, o + 1, o + W, o + 1, o + W + 1, o + W);
                else idx.push(o, o + W, o + 1, o + 1, o + W, o + W + 1);
            }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    g.setAttribute("aGive", new THREE.Float32BufferAttribute(give, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // The sides meet along the edges: points in the same place share one normal, or every edge shows as a crease.
    const nor = g.attributes.normal as THREE.BufferAttribute;
    const same = new Map<string, THREE.Vector3>();
    const key = (i: number) => `${Math.round(pos[i * 3]! * 2e3)},${Math.round(pos[i * 3 + 1]! * 2e3)},${Math.round(pos[i * 3 + 2]! * 2e3)}`;
    for (let i = 0; i < nor.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(nor, i);
        const had = same.get(key(i));
        if (had) had.add(v);
        else same.set(key(i), v);
    }
    for (let i = 0; i < nor.count; i++) {
        const v = same.get(key(i))!;
        const l = v.length() || 1;
        nor.setXYZ(i, v.x / l, v.y / l, v.z / l);
    }
    return g;
}

const build = (stones: Stone[], seed: number, fine: number) => mergeGeometries(stones.map((s, i) => hewn(s, seed + i, fine)));

/**
 * The stone itself: the keep's, in the keep's grey, darker toward its joints, rimed on top, with the light in the gaps.
 * `uLift` pushes every stone out by its own give; instanced, each copy's `aFront` does. Faded out from
 * `fade`[0] to [1] below the middle, when it is given.
 */
export function hewnMaterial(opts: { front?: boolean; fade?: [number, number]; frost?: number } = {}) {
    // frost: how pale what faces up is.
    const uniforms = { uLift: { value: 0 }, uFrost: { value: opts.frost ?? 0.55 }, uTime: { value: 0 }, uFade: { value: new THREE.Vector2(...(opts.fade ?? [99, 100])) } };
    const { normal, rough } = stoneMaps();
    const mat = new THREE.MeshStandardMaterial({ color: 0x737b88, roughness: 1, normalMap: normal, roughnessMap: rough, vertexColors: true, transparent: !!opts.fade });
    mat.normalScale.setScalar(1.9);
    const f = opts.front ? "aFront" : "uLift";
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", `#include <common>\nuniform float uLift;\nattribute vec3 aGive;\n${opts.front ? "attribute float aFront;" : ""}\nvarying vec3 vAt;\nvarying float vUp;\nvarying float vLift;`)
            .replace(
                "#include <begin_vertex>",
                `#include <begin_vertex>
transformed += aGive * ${f};
vLift = ${f} * step(0.001, dot(aGive, aGive));
vUp = objectNormal.y;
#ifdef USE_INSTANCING
vAt = (instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
vAt = transformed;
#endif`,
            );
        sh.fragmentShader = sh.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float uTime;\nuniform float uFrost;\nuniform vec2 uFade;\nvarying vec3 vAt;\nvarying float vUp;\nvarying float vLift;")
            .replace(
                "#include <color_fragment>",
                `// Kept in the vertex colour: the stone's own tone, how near an edge, whether it faces a neighbour.
float edge = vColor.g;
float face = 1.0 - vColor.b;
diffuseColor.rgb *= vColor.r * mix(1.0, 0.72, edge * edge) * mix(0.6, 1.0, face);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.77, 0.85), smoothstep(0.55, 0.9, vUp) * uFrost);
diffuseColor.a *= 1.0 - smoothstep(uFade.x, uFade.y, -vAt.y);`,
            )
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
float beat = 0.7 + 0.3 * sin(vAt.y * 2.1 - uTime * 0.8 + vAt.x);
totalEmissiveRadiance += vec3(0.62, 0.78, 1.0) * ((1.0 - face) * (0.22 + vLift * 0.9) * beat + face * smoothstep(0.7, 1.0, edge) * (0.07 * beat + vLift * 0.3));`,
            );
    };
    mat.customProgramCacheKey = () => `hewn-${!!opts.front}`;
    return { mat, uniforms };
}

/** What shines out through the gaps: a plain body of light just behind the stones' faces. */
export const gapLight = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.88, 1.15) });

/** The banners' pier, standing on y 0: a moulded plinth, drums of three stones turned from course to course, a plain
 * cap over the crown of iron, and the broken start of what it once carried. */
export function pier(phone: boolean) {
    const stones: Stone[] = [];
    const G = 0.016; // the joints
    let y = 0;
    const ring = (r: number, h: number, n: number, turn: number, d: number, give = 0, skip = -1, broken = 0) => {
        for (let i = 0; i < n; i++) {
            if (i === skip) continue;
            stones.push({ w: ((Math.PI * 2) / n) * r - G, h: h - G, d, y: y + h / 2, r, a: ((i + turn) / n) * Math.PI * 2, give, broken: broken * (0.4 + hash(i, 8)) });
        }
        y += h;
    };
    ring(0.78, 0.2, 6, 0, 0.4);
    ring(0.63, 0.16, 5, 0.3, 0.3);
    const COURSES = 5;
    for (let k = 0; k < COURSES; k++) ring(0.48, 0.56, 3, k * 0.5 + 0.15, 0.26, k > 2 ? 0.07 + 0.03 * k : 0);
    ring(0.6, 0.22, 5, 0.1, 0.34, 0.1);
    ring(0.48, 0.5, 3, 0.4, 0.26, 0.12, 1, 0.3);
    return { geo: build(stones, 11, phone ? 0.16 : 0.08), top: y };
}

/** One course of the certificates' pillar, its middle on the origin: the block a frame hangs on, and a band of three
 * under it. `gap` is the height of the whole. Only the block comes forward. */
export function course(gap: number, phone: boolean) {
    const G = 0.018;
    const bh = 0.26;
    const h = gap - bh;
    const W = 1.9;
    const D = 0.9;
    const stones: Stone[] = [{ w: W, h: h - G, d: D, y: 0, give: 1 }];
    let x = -W / 2 - 0.03;
    for (const w of [0.62, 0.82, 0.52]) {
        stones.push({ w: w - G, h: bh - G, d: D + 0.07, x: x + w / 2, y: -gap / 2 });
        x += w;
    }
    return { geo: build(stones, 5, phone ? 0.2 : 0.12), face: D / 2, W, D };
}

/** A desk of cut stone for a book: the foot, standing on y 0, its stones parted by lit joints, and in the book's own
 * sloping space the slab it lies on, with a lip to hold it. */
export function desk(phone: boolean) {
    const G = 0.018;
    const fine = phone ? 0.2 : 0.1;
    const base: Stone[] = [
        { w: 1.36, h: 0.16 - G, d: 0.98, y: 0.08 },
        { w: 0.62 - G, h: 0.44 - G, d: 0.66, x: -0.2, y: 0.38 },
        { w: 0.4 - G, h: 0.44 - G, d: 0.66, x: 0.31, y: 0.38 },
        { w: 0.42 - G, h: 0.44 - G, d: 0.66, x: -0.3, y: 0.82 },
        { w: 0.6 - G, h: 0.44 - G, d: 0.66, x: 0.21, y: 0.82 },
    ];
    const slab: Stone[] = [
        { w: 1.56, h: 0.17, d: 1.06, y: -0.087 },
        { w: 1.5, h: 0.09, d: 0.07, y: 0.03, z: 0.47 },
    ];
    return { base: build(base, 31, fine), slab: build(slab, 41, fine) };
}
