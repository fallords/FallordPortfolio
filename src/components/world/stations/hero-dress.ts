import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EMBER, FLOOR, clamp01, type Mats } from "../kit";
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
        shader.uniforms.uTime = time;
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nuniform float uTime;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nfloat loose = position.x / 0.46;\ntransformed.z += sin(position.x * 17.0 - uTime * 6.0) * 0.035 * loose;\ntransformed.y += sin(position.x * 9.0 - uTime * 4.3) * 0.018 * loose - loose * 0.03;");
    };
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.y = 3.7;
    const glow = glows(mats, [[0, 0.3, 1.32]]);
    group.add(flag, glow);
    loadDressing().then(
        (set) => {
            const add = (name: string, m: THREE.Material, x = 0, z = 0) => {
                const mesh = new THREE.Mesh(geoOf(set, name), m);
                mesh.position.set(x, 0, z);
                mesh.castShadow = mesh.receiveShadow = m === mat;
                group.add(mesh);
            };
            add("keepDress", mat);
            add("keepPanes", panes);
            for (const [x, z] of corners) {
                add("towerRoof", mat, x, z);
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
    const pineMat = new THREE.MeshStandardMaterial({ map: needles, alphaTest: 0.42, roughness: 1, side: THREE.DoubleSide });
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

    const built = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: THREE.DoubleSide });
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
    const glow = glows(mats, [...places.houses.map((a) => out(a, 0, 0.23, 0.36)), ...places.posts.map((a) => out(a, 0.09, 0.31, 0))]);
    const smoke = smokeFrom(mats, places.houses.map((a) => [...out(a, 0.22, 0.9, -0.08), 0.4]), 10);
    group.add(glow, smoke.points);
    return {
        group,
        /** t: seconds since the keep was first shown; the fires are lit after the ground has come in. */
        tick: (now: number, t: number) => {
            const lit = clamp01((t - 6) / 2);
            panes.visible = lit > 0;
            panes.color.setScalar(lit * fire(phone) * (0.95 + 0.05 * Math.sin(now * 6.1) * Math.sin(now * 2.7)));
            glow.material.opacity = lit * 0.55;
            smoke.tick(now, lit);
        },
    };
}
