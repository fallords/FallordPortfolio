import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EMBER, FLOOR, Mats, Built, dwell, glowSprite, hash, litMist } from "../kit";
import { dais } from "../dais";
import { gapLight, hewnMaterial, lay } from "../masonry";

/*
 * The experience station: a winding stair of cut stone round a pier, snow on its treads, with a landing for each role,
 * newest at the top. On each landing stand a stone cut with the month and year the role began, and a lantern. The
 * scroll goes down the stair: the tower turns and rises past, half a turn from one landing to the next, resting at
 * each while its lantern burns up. Everything the scroll drives is a pure function of it, so it all runs back.
 */

const RISE = 0.22; // one step
const STEP = Math.PI / 6; // and how far round it goes
const STEPS = 4; // between one landing and the next, half a turn on
const DROP = RISE * (STEPS + 1); // from one landing down to the next
const REST = FLOOR + DROP; // where the landing in front stands: as high as the last one is over the ground
const R0 = 0.44; // the pier
const R = 1.5; // the steps' outer edge
const RL = 1.95; // the landings'
const COURSE = DROP / 2;
const OVER = 4; // courses of the pier above the first landing, the last of them broken

/** "SEP" over "2026", cut into stone: dark in the cut, a thin light along its lower edge. */
function carved(date: string) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 400;
    const ctx = canvas.getContext("2d")!;
    const [month = "", year = ""] = date.toUpperCase().split(" ");
    ctx.textAlign = "center";
    const cut = (text: string, font: string, y: number) => {
        ctx.font = font;
        ctx.fillStyle = "rgba(225,234,248,0.5)";
        ctx.fillText(text, 257, y + 4);
        ctx.fillStyle = "rgba(14,17,24,0.92)";
        ctx.fillText(text, 256, y);
    };
    cut(month, '600 92px Georgia, "Times New Roman", serif', 118);
    cut(year, '600 200px Georgia, "Times New Roman", serif', 310);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
}

/** A lantern on an iron crook, standing on y 0, the lamp hung toward -x: its ironwork as one piece, and the flame's place. */
const FLAME = new THREE.Vector3(-0.2, 0.96, 0);
function lantern() {
    const at = (g: THREE.BufferGeometry, x: number, y: number, z = 0) => g.translate(x, y, z).toNonIndexed();
    const parts = [
        at(new THREE.CylinderGeometry(0.018, 0.022, 1.2, 8), 0, 0.6),
        at(new THREE.CylinderGeometry(0.05, 0.065, 0.05, 10), 0, 0.025),
        at(new THREE.TorusGeometry(0.1, 0.014, 6, 16, Math.PI), -0.1, 1.2),
        at(new THREE.CylinderGeometry(0.006, 0.006, 0.09, 5), FLAME.x, 1.16),
        at(new THREE.ConeGeometry(0.1, 0.08, 4).rotateY(Math.PI / 4), FLAME.x, 1.09),
        at(new THREE.BoxGeometry(0.13, 0.018, 0.13), FLAME.x, 0.87),
    ];
    for (const x of [-0.055, 0.055]) for (const z of [-0.055, 0.055]) parts.push(at(new THREE.BoxGeometry(0.01, 0.18, 0.01), FLAME.x + x, 0.96, z));
    return mergeGeometries(parts);
}

/** The hand rail's line down one flight, from one landing's edge to the next one's. */
class Rail extends THREE.Curve<THREE.Vector3> {
    constructor() {
        super(); // three marks the base class's own as protected
    }
    getPoint(t: number, out = new THREE.Vector3()) {
        const a = STEP * (1 + STEPS * t);
        return out.set(Math.sin(a) * (R - 0.07), 0.62 - DROP * t, Math.cos(a) * (R - 0.07));
    }
}

export function stair(mats: Mats, count: number, el: HTMLElement, phone: boolean): Built {
    const n = Math.max(1, count);
    const dates = (el.dataset.dates ?? "").split("|");
    const group = new THREE.Group();
    // All that turns and rises past: the first landing's tread is its y 0, and faces the reader.
    const tower = new THREE.Group();
    group.add(tower);
    const ground = -n * DROP;
    const floor = dais(phone);
    floor.mesh.position.y += ground - FLOOR;
    tower.add(floor.mesh);

    const fine = phone ? 0.2 : 0.1;
    const stone = hewnMaterial({ frost: 0.7 });
    const place = new THREE.Object3D();
    /** Copies of one stone (or a course of them), each turned by `a` and raised to `y`. */
    const many = (geo: THREE.BufferGeometry, mat: THREE.Material, at: { a: number; y: number }[], into = tower) => {
        const mesh = new THREE.InstancedMesh(geo, mat, at.length);
        at.forEach(({ a, y }, i) => {
            place.position.set(0, y, 0);
            place.rotation.set(0, a, 0);
            place.updateMatrix();
            mesh.setMatrixAt(i, place.matrix);
        });
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false; // it is all in view, or none of it
        into.add(mesh);
        return mesh;
    };

    // The pier, course on course from the ground up, its joints lit from inside.
    const ringOf = (h: number, broken = 0) =>
        [0, 1, 2].map((i) => ({ w: ((Math.PI * 2) / 3) * R0 - 0.014, h: h - 0.014, d: 0.24, y: h / 2, r: R0, a: (i / 3) * Math.PI * 2, broken: broken * (0.35 + hash(i, 8)) }));
    const whole = n * 2 + OVER - 1;
    many(lay(ringOf(COURSE), 11, fine), stone.mat, Array.from({ length: whole }, (_, k) => ({ a: k * 1.05, y: ground + k * COURSE })));
    many(lay(ringOf(COURSE, 0.3), 21, fine), stone.mat, [{ a: whole * 1.05, y: ground + whole * COURSE }]);
    const within = new THREE.Mesh(new THREE.CylinderGeometry(R0 - 0.08, R0 - 0.08, whole * COURSE - 0.1, 20, 1, true), gapLight());
    within.position.y = ground + (whole * COURSE) / 2;
    tower.add(within);

    // The steps: three stones, so no two beside each other are the same. Above the first landing the stair goes on a
    // little way and stops, not built yet.
    const treads: { a: number; y: number }[] = [];
    for (let i = 0; i < n; i++) for (let m = 1; m <= STEPS; m++) treads.push({ a: i * Math.PI + (m + 0.5) * STEP, y: -i * DROP - m * RISE });
    for (let m = 1; m <= 5; m++) treads.push({ a: -(m + 0.5) * STEP, y: m * RISE });
    for (let v = 0; v < 3; v++)
        many(lay([{ w: STEP * R - 0.012, h: RISE - 0.01, d: R - R0 + 0.06, y: -RISE / 2, r: R }], 31 + v, fine), stone.mat, treads.filter((_, k) => k % 3 === v));
    const landings = Array.from({ length: n }, (_, i) => ({ a: i * Math.PI, y: -i * DROP }));
    many(lay([{ w: 2 * STEP * RL - 0.012, h: RISE + 0.03, d: RL - R0 + 0.06, y: -(RISE + 0.03) / 2, r: RL }], 41, fine), stone.mat, landings);

    // The hand rail of each flight between two landings.
    const iron = new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.55, metalness: 0.6 });
    const rail = new Rail();
    const bars: THREE.BufferGeometry[] = [new THREE.TubeGeometry(rail, phone ? 20 : 40, 0.017, 6).toNonIndexed()];
    for (let k = 0; k <= STEPS * 2; k++) {
        const p = rail.getPoint(k / (STEPS * 2));
        const end = k === 0 || k === STEPS * 2;
        const foot = k === 0 ? 0 : -Math.min(STEPS + (end ? 1 : 0), Math.floor(k / 2 + 1)) * RISE;
        const h = p.y - foot;
        bars.push(new THREE.CylinderGeometry(end ? 0.022 : 0.009, end ? 0.022 : 0.009, h + (end ? 0.06 : 0), 6).translate(p.x, foot + h / 2 + (end ? 0.03 : 0), p.z).toNonIndexed());
    }
    many(mergeGeometries(bars), iron, landings);

    // On each landing: the stone with its date, and the lantern beside it.
    const markGeo = lay([{ w: 0.92, h: 0.82, d: 0.2, y: 0.4 }], 51, fine);
    const textGeo = new THREE.PlaneGeometry(0.82, 0.64);
    const lampGeo = lantern();
    const flameGeo = new THREE.SphereGeometry(0.03, 10, 8).scale(1, 1.5, 1);
    const fire = new THREE.Color(EMBER).lerp(new THREE.Color(0xffffff), 0.25);
    const lamps = landings.map(({ a, y }, i) => {
        const at = new THREE.Group();
        at.position.y = y;
        at.rotation.y = a;
        const mark = new THREE.Mesh(markGeo, stone.mat);
        mark.position.set(-0.22, 0, 1.5);
        mark.rotation.y = -0.06;
        const text = new THREE.Mesh(textGeo, new THREE.MeshStandardMaterial({ map: carved(dates[i] ?? ""), transparent: true, roughness: 1, depthWrite: false }));
        text.position.set(0, 0.41, 0.118);
        mark.add(text);
        const lamp = new THREE.Mesh(lampGeo, iron);
        lamp.position.set(0.68, 0, 1.52);
        const flame = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: fire }));
        flame.position.copy(FLAME);
        const glow = glowSprite(mats, EMBER, 0.9, 0);
        glow.position.copy(FLAME);
        lamp.add(flame, glow);
        mark.castShadow = mark.receiveShadow = lamp.castShadow = true;
        at.add(mark, lamp);
        tower.add(at);
        return { flame, glow };
    });
    // One light for the lantern in front: it stands where they come to rest.
    const light = new THREE.PointLight(EMBER, 0, 4.5, 2);
    light.position.set(0.4, REST + 1, 1.85);
    const mist = litMist(mats, [light.position.toArray()], 2.2);
    group.add(light, mist.points);

    let c = 0;
    let over = false;
    let flare = 0;
    const scrub = (s: number) => {
        c = dwell(s, n);
        tower.position.y = REST + c * DROP;
        tower.rotation.y = -c * Math.PI;
    };
    scrub(0);
    const reach = new THREE.Sphere(new THREE.Vector3(0, FLOOR + 1.6, 0.8), 1.5);
    return {
        group,
        parts: [],
        scrub,
        point: (ray) => (over = !!ray?.intersectsSphere(reach)),
        tick: (time) => {
            floor.uniforms.uTime.value = stone.uniforms.uTime.value = time;
            flare += ((over ? 1 : 0) - flare) * 0.08;
            const flicker = 1 + Math.sin(time * 9) * 0.05 + Math.sin(time * 14.3) * 0.04;
            let front = 0;
            lamps.forEach(({ flame, glow }, i) => {
                const near = Math.max(0, 1 - Math.abs(c - i) * 2);
                front = Math.max(front, near);
                const lit = 0.3 + near * (0.7 + flare * 0.5);
                (flame.material as THREE.MeshBasicMaterial).color.copy(fire).multiplyScalar((phone ? 1 : 1.8) * lit * flicker);
                (glow.material as THREE.SpriteMaterial).opacity = 0.75 * lit * flicker;
            });
            light.intensity = front * (1.9 + flare * 1.6) * flicker;
            mist.tick(time, front * (0.35 + flare * 0.15) * flicker);
        },
    };
}
