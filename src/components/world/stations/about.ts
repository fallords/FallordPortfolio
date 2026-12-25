import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Mats, Built, dwell, clamp01, hash, smooth } from "../kit";
import { boardArt, codeArt, sketchArt, LAYER_D as D, LAYER_W as W } from "./about-extra";
import { iceEnv } from "./works-extra";

/*
 * What I do: one device taken apart, its five layers hanging one over another "from the screen down to the board": the
 * screen with the code on it, the sheet it was drawn on, the servers behind it, the network that thinks, and the
 * circuit board at the bottom. The scroll goes down through them: those already seen lift away, and the one it is at
 * comes out toward the reader and leans to show its face. A pure function of s, so it runs backwards too; the clock
 * only adds what lives on its own (lamps, signals), and the pointer slides the layer under it out.
 */

const LAYERS = 5;
const GAP = 0.36; // between one layer and the next
const LIFT = 0.6; // how much further those above the one in front go
const T = 0.05; // a layer's thickness

/** A plate with round corners, lying flat, its top face at y 0. */
function plate(w: number, d: number, r: number, t: number) {
    const x = w / 2;
    const y = d / 2;
    const b = 0.008;
    const s = new THREE.Shape();
    s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
    s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
    return new THREE.ExtrudeGeometry(s, { depth: t - b * 2, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, b - t, 0);
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

export function stack(mats: Mats, phone: boolean): Built {
    const group = new THREE.Group();
    const rig = new THREE.Group();
    group.add(rig);
    const layers = Array.from({ length: LAYERS }, () => new THREE.Group());
    rig.add(...layers);

    const base = plate(W, D, 0.12, T);
    const metal = (color: number, roughness = 0.45, metalness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    // Lacquered glass, and metal brushed one way: both need a room to reflect, given them before they are first drawn.
    const polished = (color: number, roughness: number, metalness: number, more: THREE.MeshPhysicalMaterialParameters) =>
        new THREE.MeshPhysicalMaterial({ color, roughness, metalness, envMapIntensity: 0.45, ...more });
    const glass = (color: number) => polished(color, 0.3, 0.1, { clearcoat: 1, clearcoatRoughness: 0.05 });
    const brushed = (color: number) => polished(color, 0.38, 0.85, { anisotropy: 0.8 });
    const add = (i: number, geo: THREE.BufferGeometry, mat: THREE.Material) => {
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = mesh.receiveShadow = !mat.transparent;
        if (mat instanceof THREE.MeshPhysicalMaterial) {
            const room = (renderer: THREE.WebGLRenderer) => {
                if (mat.envMap) return;
                mat.envMap = iceEnv(renderer);
                mat.needsUpdate = true;
            };
            mesh.userData.ready = room;
            mesh.onBeforeRender = room;
        }
        layers[i]!.add(mesh);
        return mesh;
    };
    /** What is printed or shown on a layer, just over its face. */
    const face = (i: number, mat: THREE.Material, w = W, d = D, y = 0.003) => add(i, new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(0, y, 0), mat);

    // 0: the screen. Dark glass in a thin metal frame, code on it.
    add(0, base, brushed(0x4a515d));
    add(0, plate(W - 0.05, D - 0.05, 0.1, 0.01).translate(0, 0.006, 0), glass(0x0b0e14));
    const code = new THREE.MeshBasicMaterial({ map: codeArt(), transparent: true, depthWrite: false });
    face(0, code, W - 0.16, D - 0.16, 0.009);

    // 1: the drawing. A pale sheet with the screens laid out on it, the pieces being moved about lying a little over it.
    const paper = new THREE.MeshStandardMaterial({ color: 0xb4bbc6, roughness: 0.85 });
    add(1, base, paper);
    face(1, new THREE.MeshStandardMaterial({ map: sketchArt(), transparent: true, roughness: 1, depthWrite: false }));
    const cards = [
        [0.5, 0.3, 0.48, -0.3, 0x5b7fae],
        [0.5, 0.14, 0.48, 0.02, 0xe4e8ee],
        [0.5, 0.14, 0.48, 0.22, 0xe4e8ee],
    ].map(([w, d, x, z, color]) => {
        const card = add(1, plate(w!, d!, 0.03, 0.02), new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
        card.position.set(x!, 0.05, z!);
        return card;
    });

    // 2: the servers. Three blades side by side, finned, their lamps blinking as they work.
    const steel = brushed(0x5d6573);
    add(2, base, metal(0x343a45));
    const blades: THREE.BufferGeometry[] = [];
    const fins: THREE.BufferGeometry[] = [];
    for (let b = 0; b < 3; b++) {
        const x = (b - 1) * 0.72;
        blades.push(box(0.64, 0.09, D - 0.2, x, 0, 0));
        for (let k = 0; k < 13; k++) fins.push(box(0.5, 0.05, 0.022, x, 0.09, -0.52 + k * 0.06));
        for (const px of [-0.2, 0.2]) fins.push(box(0.14, 0.03, 0.14, x + px, 0.09, 0.44));
    }
    add(2, mergeGeometries(blades), steel);
    add(2, mergeGeometries(fins), metal(0x232831, 0.5));
    const LEDS = 24;
    const leds = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.014, 0.014), new THREE.MeshBasicMaterial(), LEDS);
    const m = new THREE.Matrix4();
    for (let i = 0; i < LEDS; i++) leds.setMatrixAt(i, m.makeTranslation((Math.floor(i / 8) - 1) * 0.72 - 0.245 + (i % 8) * 0.07, 0.05, (D - 0.2) / 2 + 0.004));
    leds.setColorAt(0, new THREE.Color()); // there from the start: colours added later mean another shader, built mid-flight
    layers[2]!.add(leds);

    // 3: the network. Four rows of nodes standing over dark glass, every one joined to the next row's, signals crossing.
    add(3, base, glass(0x161b25));
    const rows = [4, 6, 6, 3].map((n, r) => Array.from({ length: n }, (_, k) => new THREE.Vector3((r - 1.5) * 0.6, 0.1, (k - (n - 1) / 2) * 0.2)));
    const nodes = rows.flat();
    const ties: [THREE.Vector3, THREE.Vector3][] = [];
    rows.slice(1).forEach((row, r) => rows[r]!.forEach((a) => row.forEach((b) => ties.push([a, b]))));
    layers[3]!.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ties.flat()), new THREE.LineBasicMaterial({ color: 0x9fb9e6, transparent: true, opacity: 0.32, depthWrite: false })));
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, phone ? 10 : 16, phone ? 8 : 12), new THREE.MeshStandardMaterial({ color: 0xd4deee, roughness: 0.3, emissive: 0x7ea6ea, emissiveIntensity: 0.55 }), nodes.length);
    nodes.forEach((p, i) => balls.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
    layers[3]!.add(balls);
    const SIGNALS = 22;
    const signalGeo = new THREE.BufferGeometry();
    const signalAt = new THREE.BufferAttribute(new Float32Array(SIGNALS * 3), 3);
    signalGeo.setAttribute("position", signalAt);
    const signals = new THREE.Points(signalGeo, new THREE.PointsMaterial({ map: mats.soft, color: 0xdbe8ff, size: 0.11, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    signals.frustumCulled = false;
    layers[3]!.add(signals);

    // 4: the board. The fall alarm's own parts: an ESP32 under its can, the sensor, the LoRa radio and its coil aerial.
    add(4, base, metal(0x15332f, 0.5, 0.1));
    face(4, new THREE.MeshStandardMaterial({ map: boardArt(), transparent: true, roughness: 0.4, metalness: 0.35, depthWrite: false }));
    const can = brushed(0xb3bac4);
    add(4, mergeGeometries([box(0.46, 0.07, 0.4, -0.5, 0.01, -0.1), box(0.36, 0.06, 0.36, 0.48, 0.01, -0.22), box(0.2, 0.075, 0.17, -W / 2 + 0.08, 0, 0.34)]), can);
    const chips = [box(0.2, 0.035, 0.2, 0.02, 0, 0.24), box(0.1, 0.03, 0.14, 0.02, 0, -0.18), box(0.13, 0.03, 0.09, -0.62, 0, 0.42)];
    for (let k = 0; k < 14; k++) chips.push(box(0.05, 0.022, 0.028, 0.3 + (k % 5) * 0.09, 0, 0.14 + Math.floor(k / 5) * 0.09));
    add(4, mergeGeometries(chips), metal(0x14171c, 0.5, 0.1));
    const gold: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 16; k++) gold.push(box(0.022, 0.13, 0.022, -0.6 + k * 0.08, 0, D / 2 - 0.09), box(0.022, 0.13, 0.022, -0.6 + k * 0.08, 0, -D / 2 + 0.09));
    add(4, mergeGeometries(gold), metal(0xc79a4e, 0.35, 0.8));
    const coil = new THREE.CatmullRomCurve3(Array.from({ length: 73 }, (_, k) => new THREE.Vector3(0.93 + Math.cos((k / 8) * Math.PI * 2) * 0.045, 0.06 + Math.sin((k / 8) * Math.PI * 2) * 0.045, -0.4 + k * 0.0065)));
    add(4, new THREE.TubeGeometry(coil, 150, 0.009, 5), metal(0xc07a4a, 0.35, 0.8));
    const power = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.02, 0.03), new THREE.MeshBasicMaterial());
    power.position.set(0.72, 0.012, 0.52);
    layers[4]!.add(power);

    const light = new THREE.PointLight(0xdfe9ff, 16, 7, 2);
    light.position.set(-1.2, 1.7, 2.2);
    group.add(light);

    let c = 0;
    let hovered = -1;
    const hover = new Float32Array(LAYERS);
    const rest = new Float32Array(LAYERS); // each layer's height, and how far it is the one in front
    const near = new Float32Array(LAYERS);
    const scrub = (s: number) => {
        c = dwell(s, LAYERS);
        for (let i = 0; i < LAYERS; i++) {
            near[i] = smooth(Math.max(0, 1 - Math.abs(c - i)));
            rest[i] = (c - i) * GAP + smooth(clamp01(c - i)) * LIFT - smooth(clamp01(i - c)) * 0.16;
        }
    };
    scrub(0);

    const inv = new THREE.Matrix4();
    const local = new THREE.Ray();
    const hit = new THREE.Vector3();
    const slab = new THREE.Box3(new THREE.Vector3(-W / 2, -T, -D / 2), new THREE.Vector3(W / 2, 0.1, D / 2));
    const on = new THREE.Color();
    return {
        group,
        parts: [],
        scrub,
        hovered: () => hovered >= 0,
        point: (ray) => {
            hovered = -1;
            if (!ray) return;
            let closest = Infinity;
            layers.forEach((l, i) => {
                inv.multiplyMatrices(rig.matrix, l.matrix).invert();
                if (!local.copy(ray).applyMatrix4(inv).intersectBox(slab, hit)) return;
                const d = hit.distanceTo(local.origin);
                if (d < closest) [closest, hovered] = [d, i];
            });
        },
        tick: (time) => {
            rig.rotation.y = 0.5 + Math.sin(time * 0.25) * 0.05;
            rig.position.y = 0.1 + Math.sin(time * 0.6) * 0.025;
            layers.forEach((l, i) => {
                hover[i]! += ((i === hovered ? 1 : 0) - hover[i]!) * 0.12;
                l.position.set(0, rest[i]!, near[i]! * 0.3 + hover[i]! * 0.14);
                l.rotation.x = near[i]! * 0.26;
            });
            cards.forEach((card, k) => (card.position.y = 0.05 + near[1]! * (0.05 + 0.02 * Math.sin(time * 1.1 + k * 1.3))));
            for (let i = 0; i < LEDS; i++) {
                const busy = hash(i, Math.floor(time * (2 + hash(i, 3) * 5))) > 0.45;
                leds.setColorAt(i, on.setHex(i % 8 === 0 ? 0xffb45e : 0x8fc4ff).multiplyScalar(busy ? 1.5 : 0.25));
            }
            leds.instanceColor!.needsUpdate = true;
            for (let i = 0; i < SIGNALS; i++) {
                const t = time * (0.35 + hash(i, 5) * 0.3) + hash(i, 6);
                const [a, b] = ties[Math.floor(hash(i, Math.floor(t), 7) * ties.length)]!;
                hit.lerpVectors(a, b, t % 1);
                signalAt.setXYZ(i, hit.x, hit.y, hit.z);
            }
            signalAt.needsUpdate = true;
            (power.material as THREE.MeshBasicMaterial).color.setHex(0xff7a4a).multiplyScalar(time % 1.6 < 0.2 ? 2 : 0.35);
        },
    };
}
