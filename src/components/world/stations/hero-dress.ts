import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EMBER, FLOOR, clamp01, letThrough, litMist, type Mats } from "../kit";
import { FORM, WIND, smokeFrom, standing, type Shared } from "./hero-extra";
import places from "./hero-places.json";

/*
 * What gives the hero its scale and its life: the keep's slate roofs, gate and lit windows, and on the moor a wood of
 * snow-laden pines, a few cottages and a line of lanterns along the path. All modelled in Blender (dressing.glb,
 * pines.glb); where each tree and house stands was worked out there too, on the moor's own ground (hero-places.json).
 */

let dressing: Promise<THREE.Group> | null = null;
const loadDressing = () => (dressing ??= new GLTFLoader().loadAsync("/hero/dressing.glb").then((g) => g.scene));
const geoOf = (set: THREE.Group, name: string) => (set.getObjectByName(name) as THREE.Mesh).geometry;

/** Fire behind glass: flat, brighter than white so the bloom picks it up; `lit` (0..1) is how far it has been lit. */
const paneMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
/** A phone has no bloom, and there a brighter flame only goes pale. */
const fire = (phone: boolean) => (phone ? 0.95 : 1.9);

/** The soft light round each flame, one point each, in one draw call. */
function glows(mats: Mats, at: number[][]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(at.flat(), 3));
    const mat = new THREE.PointsMaterial({ map: mats.soft, color: EMBER, size: 0.75, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    return new THREE.Points(geo, mat);
}

/** The dressing without its stepped roof: every triangle wholly above `y` and off the spire's axis (radius `spire`) dropped. */
function unroofed(geo: THREE.BufferGeometry, y: number, spire: number) {
    const p = geo.attributes.position!;
    const src = geo.index!.array;
    const keep: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
        const t = [src[i]!, src[i + 1]!, src[i + 2]!];
        const roofed = t.every((k) => p.getY(k) >= y) && t.some((k) => Math.hypot(p.getX(k), p.getZ(k)) > spire);
        if (!roofed) keep.push(...t);
    }
    const out = geo.clone();
    out.setIndex(keep);
    return out;
}

/**
 * Slate laid in courses on a smooth roof, each slate its own shade with the shadow of the one above along its foot,
 * and snow lying in drifts across them rather than on every course. Forms top-down with the keep (uIntro).
 */
function slateRoof(form: THREE.IUniform) {
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a6370, roughness: 0.8, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uIntro = form;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vRoof;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRoof = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace(
                "#include <common>",
                `#include <common>
uniform float uIntro;
varying vec3 vRoof;
${FORM}
float rh(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
float rnoise(vec2 x) {
    vec2 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + 1.0), f.x), f.y);
}`,
            )
            .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>\nfloat form = formAt(vRoof.y + (${FLOOR.toFixed(2)}));\nif (form > 0.9999) discard;`)
            .replace(
                "#include <color_fragment>",
                `#include <color_fragment>
// Round the roof (arc length) and up it: courses about 4 cm high, each other one set over by half a slate.
float row = vRoof.y * 24.0;
float across = atan(vRoof.z, vRoof.x) * length(vRoof.xz) * 34.0 + step(0.5, fract(row * 0.5)) * 0.5;
vec2 slate = vec2(floor(across), floor(row));
float lip = fract(row);
float shade = (0.82 + 0.3 * rh(slate)) * mix(0.5, 1.0, smoothstep(0.0, 0.3, lip)) * mix(0.75, 1.0, smoothstep(0.0, 0.08, abs(fract(across) - 0.5) * 2.0 - 0.9 + 0.08));
// Snow: a dusting over all of it, thicker in soft streaks down the slope (where it slid and caught) and along each
// slate's foot; the slates still show through.
vec2 at = vec2(atan(vRoof.z, vRoof.x) * 6.0, vRoof.y * 3.0);
float drift = rnoise(at * 1.3) * 0.6 + rnoise(at * 3.7 + 3.1) * 0.4;
float snow = 0.18 + 0.34 * smoothstep(0.35, 0.85, drift) + (1.0 - smoothstep(0.0, 0.2, lip)) * 0.16;
diffuseColor.rgb = mix(diffuseColor.rgb * shade, vec3(0.8, 0.84, 0.9), clamp(snow, 0.0, 1.0));`,
            )
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += form * vec3(0.5, 0.7, 1.0) * 1.2;");
    };
    mat.customProgramCacheKey = () => "hero-slate";
    return mat;
}

/**
 * The keep's roofs, gatehouse and windows, forming top-down with its stone (`form`: keepStone's uIntro). tick(time, t):
 * t in seconds since the keep was first shown; its windows are lit once the stone has set. `hold` is told where the panes
 * are once they have loaded.
 */
export function keepDress(mats: Mats, phone: boolean, form: THREE.IUniform, corners: [number, number][], hold: (panes: THREE.Vector3[]) => void) {
    const group = new THREE.Group();
    group.position.y = FLOOR;
    const time = { value: 0 };
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uIntro = form;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying float vUp;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>\nvUp = position.y + (${FLOOR.toFixed(2)});`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", `#include <common>\nuniform float uIntro;\nvarying float vUp;\n${FORM}`)
            .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nfloat form = formAt(vUp);\nif (form > 0.9999) discard;")
            .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += form * vec3(0.5, 0.7, 1.0) * 1.2;");
    };
    mat.customProgramCacheKey = () => "hero-dress";
    const panes = paneMat();
    // A pennant on the keep's spire, streaming with the wind.
    const flagGeo = new THREE.PlaneGeometry(0.46, 0.17, 16, 1).translate(0.23, 0, 0);
    const fp = flagGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < fp.count; i++) fp.setY(i, fp.getY(i) * (1 - (fp.getX(i) / 0.46) * 0.85));
    const flagMat = new THREE.MeshStandardMaterial({ color: 0x7c2b2a, roughness: 0.95, side: THREE.DoubleSide });
    flagMat.onBeforeCompile = (shader) => {
        letThrough(shader, 3);
        shader.uniforms.uTime = time;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nuniform float uTime;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat loose = position.x / 0.46;\ntransformed.z += sin(position.x * 17.0 - uTime * 6.0) * 0.035 * loose;\ntransformed.y += sin(position.x * 9.0 - uTime * 4.3) * 0.018 * loose - loose * 0.03;");
    };
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.y = 3.7;
    const glow = glows(mats, [[0, 0.3, 1.32]]);
    const mist = litMist(mats, [[0, 0.35, 1.36]], 2);
    group.add(flag, glow, mist.points);
    loadDressing().then(
        (set) => {
            const add = (name: string, m: THREE.Material, x = 0, z = 0, geo = geoOf(set, name)) => {
                const mesh = new THREE.Mesh(geo, m);
                mesh.position.set(x, 0, z);
                mesh.castShadow = mesh.receiveShadow = m === mat;
                group.add(mesh);
            };
            add("keepDress", mat, 0, 0, unroofed(geoOf(set, "keepDress"), 2.38, 0.07));
            add("keepPanes", panes);
            const towerBase = unroofed(geoOf(set, "towerRoof"), 1.45, 0.06);
            // Slate roofs, smooth under their courses: the keep's a pyramid on its square, the towers' cones.
            const roof = slateRoof(form);
            const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(0.449 * Math.SQRT2, 1.18, 4, 1, true).rotateY(Math.PI / 4).translate(0, 2.38 + 0.59, 0), roof);
            const towerRoof = new THREE.ConeGeometry(0.47, 1.3, 64, 1, true).translate(0, 1.45 + 0.65, 0);
            keepRoof.castShadow = keepRoof.receiveShadow = true;
            group.add(keepRoof);
            for (const [x, z] of corners) {
                add("towerRoof", mat, x, z, towerBase);
                const cone = new THREE.Mesh(towerRoof, roof);
                cone.position.set(x, 0, z);
                cone.castShadow = cone.receiveShadow = true;
                group.add(cone);
                add("towerPanes", panes, x, z);
            }
            const at = (name: string, x = 0, z = 0) => {
                const p = geoOf(set, name).attributes.position!;
                return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).add(new THREE.Vector3(x, FLOOR, z)));
            };
            hold([...at("keepPanes"), ...corners.flatMap(([x, z]) => at("towerPanes", x, z))]);
        },
        () => {}, // without its dressing the keep is still a keep
    );
    return {
        group,
        tick: (now: number, t: number, spin: number) => {
            time.value = now;
            const lit = clamp01((t - 4.8) / 1.8);
            panes.visible = lit > 0;
            panes.color.setScalar(lit * fire(phone) * (0.94 + 0.06 * Math.sin(now * 7.3) * Math.sin(now * 3.1)));
            glow.material.opacity = lit * 0.5;
            mist.tick(now, lit * 0.5);
            flag.visible = t > 4.4;
            flag.scale.x = Math.max(0.01, clamp01((t - 4.4) / 0.8));
            flag.rotation.y = -Math.atan2(WIND.y, WIND.x) - spin;
        },
    };
}

/** The wood, the cottages and the lanterns, on the moor: they come in with its ground, square by square. */
export function settlement(mats: Mats, phone: boolean, shared: Shared) {
    const group = new THREE.Group();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const tint = new THREE.Color();
    const stand = (geo: THREE.BufferGeometry, mat: THREE.Material, at: number[][], place: (a: number[]) => void, shadow = true) => {
        const mesh = new THREE.InstancedMesh(geo, mat, at.length);
        at.forEach((a, i) => {
            place(a);
            mesh.setMatrixAt(i, m);
        });
        mesh.castShadow = mesh.receiveShadow = shadow;
        group.add(mesh);
        return mesh;
    };

    const needles = new THREE.TextureLoader().load("/hero/needles.webp");
    needles.colorSpace = THREE.SRGBColorSpace;
    needles.anisotropy = 4;
    const pineMat = new THREE.MeshLambertMaterial({ map: needles, alphaTest: 0.42, reflectivity: 0, side: THREE.DoubleSide });
    pineMat.onBeforeCompile = (shader) => {
        standing(shader, shared);
        // Both sides of a bough are lit as its upper side is: the tree shades as one soft cone, not as loose cards.
        shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;");
    };
    pineMat.customProgramCacheKey = () => "hero-pines";
    new GLTFLoader().load(
        "/hero/pines.glb",
        (gltf) => {
            const near = (a: number[]) => a[2]! > -3; // farther back the simple tree looks the same
            // A phone gets the nearest trees and every third of the rest.
            const pines = phone ? places.pines.filter((a, i) => a[2]! > 2 || i % 3 === 0) : places.pines;
            const sets: [string, number[][]][] = phone
                ? [["pineB", pines.filter((a) => a[2]! > 2)], ["pineFar", pines.filter((a) => a[2]! <= 2)]]
                : [["pineA", pines.filter((a, i) => near(a) && i % 2 === 0)], ["pineB", pines.filter((a, i) => near(a) && i % 2 === 1)], ["pineFar", pines.filter((a) => !near(a))]];
            for (const [name, at] of sets) {
                const mesh = stand(
                    geoOf(gltf.scene as THREE.Group, name),
                    pineMat,
                    at,
                    ([x, y, z, s, turn]) => m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, turn!, 0)), new THREE.Vector3(s! * 1.05, s!, s! * 1.05)),
                    name !== "pineFar",
                );
                at.forEach((a, i) => mesh.setColorAt(i, tint.setScalar(0.78 + ((a[4]! * 7.3) % 1) * 0.3)));
            }
        },
        undefined,
        () => {},
    );

    const built = new THREE.MeshLambertMaterial({ vertexColors: true, reflectivity: 0, flatShading: true, side: THREE.DoubleSide });
    built.onBeforeCompile = (shader) => standing(shader, shared);
    built.customProgramCacheKey = () => "hero-built";
    const panes = paneMat();
    const one = new THREE.Vector3(1, 1, 1);
    const turned = ([x, y, z, ry]: number[]) => m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, ry!, 0)), one);
    loadDressing().then(
        (set) => {
            stand(geoOf(set, "cottage"), built, places.houses, turned);
            stand(geoOf(set, "cottagePanes"), panes, places.houses, turned, false);
            stand(geoOf(set, "post"), built, places.posts, turned);
            stand(geoOf(set, "postPanes"), panes, places.posts, turned, false);
        },
        () => {},
    );
    const out = (a: number[], x: number, y: number, z: number) => {
        const c = Math.cos(a[3]!);
        const s = Math.sin(a[3]!);
        return [a[0]! + x * c + z * s, a[1]! + y, a[2]! - x * s + z * c];
    };
    const fires = [...places.houses.map((a) => out(a, 0, 0.23, 0.36)), ...places.posts.map((a) => out(a, 0.09, 0.31, 0))];
    const glow = glows(mats, fires);
    const mist = litMist(mats, fires, 2.4);
    const smoke = smokeFrom(mats, places.houses.map((a) => [...out(a, 0.22, 0.9, -0.08), 0.4]), 10);
    group.add(glow, mist.points, smoke.points);
    return {
        group,
        /** t: seconds since the keep was first shown; the fires are lit after the ground has come in. */
        tick: (now: number, t: number) => {
            const lit = clamp01((t - 6) / 2);
            panes.visible = lit > 0;
            panes.color.setScalar(lit * fire(phone) * (0.95 + 0.05 * Math.sin(now * 6.1) * Math.sin(now * 2.7)));
            glow.material.opacity = lit * 0.55;
            mist.tick(now, lit * 0.5);
            smoke.tick(now, lit);
        },
    };
}
