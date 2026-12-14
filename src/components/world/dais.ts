import * as THREE from "three";
import { FLOOR, fbm, noise2 } from "./kit";

/*
 * The round stone floor a station stands on, after igloo.inc's last scene: flat rings of cut stone, each a step from the
 * next, with cold light standing in the steps and running out over the stone beside them. Its slabs and worn patches
 * are worked out in the shader over the keep's own stone maps; its rim dissolves into the mist.
 */

/** The steps, middle out: each riser's radius, and the height of the stone from there out to the next. */
const STEPS: [number, number][] = [
    [1.02, 0],
    [1.62, 0.07],
    [2.5, 0],
    [2.72, 0.05],
    [3.75, -0.03],
];
const TOP = 0.14; // the middle plate
const RIM = 7;

let maps: { normal: THREE.Texture; rough: THREE.Texture } | null = null;
/** The keep's stone maps (hero-extra's keepStone), shared by everything cut from the same stone after it. */
export function stoneMaps() {
    if (!maps) {
        const load = (url: string) => {
            const tex = new THREE.TextureLoader().load(url);
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.anisotropy = 8;
            return tex;
        };
        maps = { normal: load("/hero/stone-normal.jpg"), rough: load("/hero/stone-rough.jpg") };
    }
    return maps;
}

const CELLS = 8; // how far the worn patches go before they repeat
let wear: THREE.DataTexture | null = null;
/** The stone's worn patches (r) and single soft blotches (g), worked out once: for every pixel of so wide a floor, every
 * frame, the noise was the dearest thing in the scene. */
function wearMap() {
    if (wear) return wear;
    const S = 256;
    const px = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
            const u = (x / S) * CELLS;
            const v = (y / S) * CELLS;
            px.set([(fbm(u, v, 4, 5, CELLS) / 0.9375) * 255, noise2(u, v, 2, CELLS) * 255, 0, 255], (y * S + x) * 4);
        }
    wear = new THREE.DataTexture(px, S, S);
    wear.wrapS = wear.wrapT = THREE.RepeatWrapping;
    wear.minFilter = THREE.LinearMipmapLinearFilter;
    wear.magFilter = THREE.LinearFilter;
    wear.generateMipmaps = true;
    wear.needsUpdate = true;
    return wear;
}

export function dais(phone: boolean) {
    const pts: THREE.Vector2[] = [new THREE.Vector2(0, TOP)];
    const bev = 0.012;
    let y = TOP;
    for (const [r, next] of STEPS) {
        // Down (or up) the riser, its upper edge a little worn.
        const up = next > y;
        pts.push(new THREE.Vector2(r - (up ? 0 : bev), y), new THREE.Vector2(r, up ? next - bev : y - bev), new THREE.Vector2(r + (up ? bev : 0), next));
        y = next;
    }
    pts.push(new THREE.Vector2(5.2, y), new THREE.Vector2(RIM, y));
    // From the rim in, so the treads face up.
    const geo = new THREE.LatheGeometry(pts.reverse(), phone ? 72 : 144).toNonIndexed();
    geo.computeVertexNormals(); // flat treads and crisp steps
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) * 0.42, pos.getZ(i) * 0.42);

    const uniforms = { uTime: { value: 0 }, uLight: { value: 1 }, tWear: { value: wearMap() } };
    const { normal, rough } = stoneMaps();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3e4550, roughness: 1, normalMap: normal, roughnessMap: rough, transparent: true });
    mat.normalScale.setScalar(1.5);
    mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms);
        sh.vertexShader = sh.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vD;\nvarying float vRise;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvD = position;\nvRise = 1.0 - smoothstep(0.2, 0.6, abs(objectNormal.y));");
        sh.fragmentShader = sh.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
uniform float uTime;
uniform float uLight;
varying vec3 vD;
varying float vRise;
float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
uniform sampler2D tWear;
float vn(vec2 p) { return texture2D(tWear, p / ${CELLS.toFixed(1)}).g; }
float fb(vec2 p) { return texture2D(tWear, p / ${CELLS.toFixed(1)}).r; }
const float R[${STEPS.length}] = float[](${STEPS.map(([r]) => r.toFixed(2)).join(", ")});
`,
            )
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
float rad = length(vD.xz);
// Which ring this is, and the light that runs out over the stone from the steps beside it.
float ring = 0.0;
float spill = 0.0;
for (int k = 0; k < ${STEPS.length}; k++) {
    ring += step(R[k] + 0.006, rad);
    float d = rad - R[k];
    spill += (d > 0.0 ? exp(-d * 5.5) : 0.35 * exp(d * 14.0)) * (k == 3 ? 0.4 : 1.0);
}
// The slabs of each ring: cut radially, every slab its own tone.
float slabs = ring < 0.5 ? 1.0 : 5.0 + ring * 4.0;
float ang = (atan(vD.z, vD.x) / 6.2831853 + 0.5 + ring * 0.137) * slabs;
float cut = abs(fract(ang) - 0.5);
float joint = ring < 0.5 ? 0.0 : 1.0 - smoothstep(0.004, 0.013, (0.5 - cut) / slabs * 6.2831853 * rad);
float tone = h1(vec2(floor(ang), ring + 2.0));
float worn = fb(vD.xz * 1.7);
diffuseColor.rgb *= (0.78 + 0.3 * tone) * (0.55 + 0.9 * worn);
diffuseColor.rgb *= 1.0 - joint * 0.75;
// A breath of rime, thickest toward the rim.
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.66, 0.75), smoothstep(0.3, 0.8, vn(vD.xz * 2.3 + 11.0) * 0.6 + worn * 0.4) * smoothstep(1.0, 5.0, rad) * 0.28 * (1.0 - joint) * (1.0 - vRise));
diffuseColor.a *= 1.0 - smoothstep(0.0, 1.0, (rad - 3.4 + (vn(vD.xz * 0.6 + 2.0) * 0.6 + worn * 0.4 - 0.5) * 2.6) / 2.5);`,
            )
            .replace(
                "#include <emissivemap_fragment>",
                `#include <emissivemap_fragment>
// The light breathes slowly round the rings and goes outward.
float beat = 0.82 + 0.18 * sin(rad * 2.2 - uTime * 0.7);
float round_ = 0.72 + 0.28 * sin(atan(vD.z, vD.x) * 2.0 + ring * 1.7 + uTime * 0.12);
totalEmissiveRadiance += vec3(0.62, 0.78, 1.0) * uLight * beat * round_ * (vRise * 1.5 + spill * (1.0 - vRise) * (0.1 + 0.25 * worn) * (1.0 - joint * 0.5));`,
            );
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = FLOOR - TOP;
    mesh.receiveShadow = true;
    return { mesh, uniforms };
}
