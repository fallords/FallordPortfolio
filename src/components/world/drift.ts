import * as THREE from "three";
import { FLOOR, Mats, hash } from "./kit";

/**
 * What hangs in the air along a flight between two stations, so the void does not slide by empty and the move reads
 * as travel, not a cut: broken rock between the banners and the stone circle ("rock"), loose leaves of parchment
 * between the certificates and the first tome ("page"). With thin mist the camera passes through.
 */
export function drift(mats: Mats, phone: boolean, kind: "rock" | "page" = "rock") {
    const group = new THREE.Group();
    group.visible = false;
    const v = new THREE.Vector3();
    const pages = kind === "page";

    let geo: THREE.BufferGeometry;
    if (pages) {
        // A leaf a little curled along its length, as old paper lies.
        geo = new THREE.PlaneGeometry(0.42, 0.56, 6, 1);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) pos.setZ(i, (pos.getX(i) / 0.21) ** 2 * 0.04);
        geo.computeVertexNormals();
    } else {
        // One rugged lump, worn by noise on two scales and flattened a little, so each copy reads as a split-off slab.
        geo = new THREE.IcosahedronGeometry(1, phone ? 2 : 3);
        const pos = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i);
            const n = Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.6 - v.x) * 0.16 + Math.sin(v.x * 9 + v.z * 7 + v.y * 5) * 0.04;
            // Stepped a little, as stone breaks along its bedding.
            const r = 1 + Math.round((n + 0.1) * 7) / 7 - 0.1;
            v.multiplyScalar(r);
            v.y *= 0.62;
            pos.setXYZ(i, v.x, v.y, v.z);
        }
        geo.computeVertexNormals();
    }

    const count = pages ? (phone ? 8 : 18) : phone ? 14 : 32;
    const mat = pages ? new THREE.MeshStandardMaterial({ color: 0xece2c9, roughness: 0.85, side: THREE.DoubleSide, bumpMap: mats.cloth, bumpScale: 0.3 }) : mats.dark;
    const rocks = new THREE.InstancedMesh(geo, mat, count);
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    group.add(rocks);

    // Thin mist the camera passes through high over the gap.
    const mist: THREE.Sprite[] = [];
    for (let i = 0; i < (phone ? 4 : 9); i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mats.soft, color: 0xffffff, transparent: true, opacity: 0.1 + hash(i, 41) * 0.08, depthWrite: false }));
        s.scale.set(7 + hash(i, 42) * 7, 3 + hash(i, 43) * 2, 1);
        group.add(s);
        mist.push(s);
    }

    const home: THREE.Vector3[] = Array.from({ length: count }, () => new THREE.Vector3());
    const size: number[] = [];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();

    /**
     * Strew the pieces along the way from station `a` to station `b`, and push any of them off the camera's
     * own line (`path`, points along it) so the camera never flies through one.
     */
    const place = (a: THREE.Vector3, b: THREE.Vector3, path: THREE.Vector3[]) => {
        for (let i = 0; i < count; i++) {
            // Leaves keep to the middle of the way, so neither station's own view is crowded with them.
            const t = pages ? 0.2 + (i / (count - 1)) * 0.6 : 0.08 + (i / (count - 1)) * 0.84;
            // Off to both sides of the way and below its top, then pushed clear of the camera's line itself.
            const side = (i % 2 ? 1 : -1) * (2.6 + hash(i, 1) * 4.5);
            home[i]!.set(
                a.x + (b.x - a.x) * t + side,
                a.y + FLOOR + 2 + Math.sin(Math.PI * t) * 5 - hash(i, 2) * 4,
                a.z + (b.z - a.z) * t + (hash(i, 3) - 0.5) * 6,
            );
            size[i] = pages ? 0.7 + hash(i, 4) * 0.5 : 0.25 + hash(i, 4) ** 2 * (i % 5 ? 0.6 : 1.4);
            const clear = pages ? 3 : 2.2 + size[i]! * 1.6;
            for (const q of path) {
                v.subVectors(home[i]!, q);
                const d = v.length();
                if (d < clear) home[i]!.add(v.multiplyScalar((clear - d) / Math.max(d, 1e-3)));
            }
        }
        mist.forEach((s, i) => {
            const t = 0.25 + (i / Math.max(1, mist.length - 1)) * 0.5;
            s.position.set(a.x + (b.x - a.x) * t + (hash(i, 44) - 0.5) * 6, a.y + FLOOR + 6 + hash(i, 45) * 4, a.z + (b.z - a.z) * t + (hash(i, 46) - 0.5) * 4);
        });
    };

    /** Each piece turns and bobs slowly, on its own beat. */
    const tick = (time: number) => {
        for (let i = 0; i < count; i++) {
            const h = home[i]!;
            // Leaves sway and drift down a little and back, turning slowly over; rock only bobs and turns.
            const k = pages ? 4 : 1;
            p.set(h.x + (pages ? Math.sin(time * 0.3 + i * 1.7) * 0.3 : 0), h.y + Math.sin(time * 0.4 + i) * 0.18 * (pages ? 2 : 1), h.z);
            e.set(hash(i, 5) * 6 + time * 0.05 * k * (hash(i, 6) - 0.5), hash(i, 7) * 6 + time * 0.08 * k * (hash(i, 8) - 0.5), hash(i, 9) * 6 + (pages ? Math.sin(time * 0.5 + i) * 0.4 : 0));
            q.setFromEuler(e);
            const s = size[i]!;
            if (pages) sc.setScalar(s);
            else sc.set(s * (0.8 + hash(i, 10) * 0.5), s, s * (0.8 + hash(i, 11) * 0.5));
            rocks.setMatrixAt(i, m.compose(p, q, sc));
        }
        rocks.instanceMatrix.needsUpdate = true;
    };

    return { group, place, tick };
}
