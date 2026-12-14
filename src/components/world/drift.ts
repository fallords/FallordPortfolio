import * as THREE from "three";
import { FLOOR, Mats, hash } from "./kit";

/**
 * What hangs in the air along a flight between two stations, so the move reads as travel: thin mist the camera passes
 * through and, with `pages`, loose leaves of parchment (from the certificates on to the papers).
 */
export function drift(mats: Mats, phone: boolean, pages: boolean) {
    const group = new THREE.Group();
    group.visible = false;
    const v = new THREE.Vector3();

    // A leaf a little curled along its length, as old paper lies.
    const geo = new THREE.PlaneGeometry(0.42, 0.56, 6, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, (pos.getX(i) / 0.21) ** 2 * 0.04);
    geo.computeVertexNormals();
    const count = !pages ? 0 : phone ? 8 : 18;
    const leaves = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xd2cfc6, roughness: 0.85, side: THREE.DoubleSide, bumpMap: mats.cloth, bumpScale: 0.3 }), count);
    leaves.castShadow = leaves.receiveShadow = true;
    leaves.frustumCulled = false;
    if (pages) group.add(leaves);

    // Thin mist the camera passes through high over the gap.
    const mist: THREE.Sprite[] = [];
    for (let i = 0; i < (phone ? 4 : 9); i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mats.soft, color: 0xc0c6d4, transparent: true, opacity: 0.1 + hash(i, 41) * 0.08, depthWrite: false }));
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
            const t = 0.2 + (i / (count - 1)) * 0.6;
            // Off to both sides of the way and below its top, then pushed clear of the camera's line itself.
            const side = (i % 2 ? 1 : -1) * (2.6 + hash(i, 1) * 4.5);
            home[i]!.set(
                a.x + (b.x - a.x) * t + side,
                a.y + FLOOR + 2 + Math.sin(Math.PI * t) * 5 - hash(i, 2) * 4,
                a.z + (b.z - a.z) * t + (hash(i, 3) - 0.5) * 6,
            );
            size[i] = 0.7 + hash(i, 4) * 0.5;
            const clear = 3;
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

    /** Each leaf turns and bobs slowly, on its own beat. */
    const tick = (time: number) => {
        for (let i = 0; i < count; i++) {
            const h = home[i]!;
            // Swaying, down a little and back, turning slowly over.
            p.set(h.x + Math.sin(time * 0.3 + i * 1.7) * 0.3, h.y + Math.sin(time * 0.4 + i) * 0.36, h.z);
            e.set(hash(i, 5) * 6 + time * 0.2 * (hash(i, 6) - 0.5), hash(i, 7) * 6 + time * 0.32 * (hash(i, 8) - 0.5), hash(i, 9) * 6 + Math.sin(time * 0.5 + i) * 0.4);
            q.setFromEuler(e);
            leaves.setMatrixAt(i, m.compose(p, q, sc.setScalar(size[i]!)));
        }
        leaves.instanceMatrix.needsUpdate = true;
    };

    return { group, place, tick };
}
