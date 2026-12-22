import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { FLOOR, hash, smooth, clamp01, dwell, Mats, Built } from "../kit";
import { course, gapLight, hewnMaterial } from "../masonry";
import {
    OPEN_W, OPEN_H, BORDER, parseList, withGlow, imageMaterial, nameCard, plusMarkers, numeral,
} from "./certs-extra";

/*
 * The certificates: a tall pillar of cut stone standing in the mist, light in its joints, each certificate in a moulded
 * oak frame with a gilt slip on a stone of its own (the frame modelled in Blender, public/certs/frame.glb, drawn as one
 * instance per certificate). A certificate with no picture shows a parchment card with its name. As the reader scrolls
 * through the station the pillar rises past, a stone at a time; the stone in front comes forward out of the pillar, its
 * frame lit, and the light behind it shows. Hovering a frame lifts it off the stone, lights its gilt blue-white, and
 * sets igloo's "+" markers at its corners with its number in roman numerals. Everything but the hover is a pure
 * function of the scroll (s) and the clock.
 */

const GAP = 1.45; // between one frame and the next, up the pillar
const SHOWN = [-6, 5] as const; // frames drawn, counted from the front one: more above it, where the flight onward climbs past
const MODEL = "/certs/frame.glb";
const SIZE = 0.87; // the frame's, in its stone
const OUT = 0.2; // how far the front stone comes out of the pillar
const MORE = 3; // plain courses above the first certificate
const BELOW = 9; // and below the last, seen down to from the flight onward

export function seals(mats: Mats, n: number, el: HTMLElement, phone: boolean): Built {
    const group = new THREE.Group();
    const images = parseList(el.dataset.images);
    const names = parseList(el.dataset.names);
    const count = Math.max(1, Math.min(16, images.length || names.length || n));

    // The pillar, turned a little from square to the reader (square on a phone, which has no width to spare); everything on it is placed in its space.
    const wall = new THREE.Matrix4().makeRotationY(phone ? 0 : 0.2).setPosition(0, -0.4, -0.35);
    const { geo: courseGeo, face, W, D } = course(GAP, phone);
    const courses = count + MORE + BELOW;
    const front = new THREE.InstancedBufferAttribute(new Float32Array(courses), 1);
    courseGeo.setAttribute("aFront", front);
    const stone = hewnMaterial({ front: true, fade: [7, 11] });
    const pillar = new THREE.InstancedMesh(courseGeo, stone.mat, courses);
    pillar.castShadow = pillar.receiveShadow = true;
    pillar.frustumCulled = false;
    // The light inside it, seen through the joints: from below the view up to just under the topmost stone (see layout).
    const within = new THREE.Mesh(new THREE.BoxGeometry(W - 0.14, 1, D - 0.14).translate(0, 0.5, 0), gapLight());
    within.applyMatrix4(wall);
    within.position.y -= 7;

    // The parchment behind the picture, showing round it when the picture's shape is not the frame's.
    const backing = new THREE.InstancedMesh(new THREE.PlaneGeometry(OPEN_W, OPEN_H), new THREE.MeshStandardMaterial({ color: 0xd6d1c4, roughness: 0.9, bumpMap: mats.cloth, bumpScale: 0.5 }), count);
    backing.castShadow = true;
    backing.frustumCulled = false; // the frames travel far from where the instances' bounds were taken

    // The frame set, one instanced mesh per part of the model, all placed by the frame's own matrix. Until the model
    // arrives (or if it never does) the pictures hang bare on their parchment, which still reads.
    const body: THREE.InstancedMesh[] = [];
    let giltGlow: THREE.InstancedBufferAttribute | null = null;
    new GLTFLoader().load(
        MODEL,
        (gltf) => {
            gltf.scene.traverse((o) => {
                // The model's chains, seal and ribbons are from when the frames hung free.
                if (!(o instanceof THREE.Mesh) || (o.name !== "slip" && o.name !== "frame")) return;
                const mat = o.material as THREE.MeshStandardMaterial;
                if (o.name === "slip") giltGlow = withGlow(mat, o.geometry, count);
                const mesh = new THREE.InstancedMesh(o.geometry, mat, count);
                mesh.castShadow = true;
                mesh.frustumCulled = false;
                body.push(mesh);
            });
            group.add(...body);
            layout(0);
        },
        undefined,
        () => {},
    );

    // The pictures: one mesh each (each has its own texture). The name card shows until the picture has loaded.
    const plane = new THREE.PlaneGeometry(OPEN_W * 0.94, OPEN_H * 0.94);
    const fit = Array.from({ length: count }, () => new THREE.Vector3(1, 1, 1));
    const tall = new Uint8Array(count); // a portrait scan: its frame hangs upright, turned a quarter
    const fitTo = (i: number, w: number, h: number) => {
        // Contained in the opening, never cropped: a certificate must be read whole.
        const a = w / h;
        tall[i] = a < 1 ? 1 : 0;
        if (tall[i]) {
            // The opening is OPEN_H wide and OPEN_W tall once the frame is turned; the picture is turned back upright.
            const A = OPEN_H / OPEN_W;
            fit[i]!.set(a < A ? a : A, a < A ? OPEN_W / OPEN_H : 1 / a, 1);
            return;
        }
        const A = OPEN_W / OPEN_H;
        fit[i]!.set(a > A ? 1 : a / A, a > A ? A / a : 1, 1);
    };
    const pics = Array.from({ length: count }, (_, i) => {
        const mat = imageMaterial(nameCard(names[i] ?? "", i));
        const mesh = new THREE.Mesh(plane, mat);
        mesh.matrixAutoUpdate = false;
        fitTo(i, 700, 500);
        return mesh;
    });
    const requested = new Uint8Array(count);
    const loader = new THREE.TextureLoader();
    const load = (i: number) => {
        requested[i] = 1;
        const url = images[i];
        if (!url) return;
        // No larger than it is ever seen here (the full size is the viewer's), so it is quick to fetch and to send to the card.
        loader.load(`/_next/image?url=${encodeURIComponent(url)}&w=${phone ? 640 : 1080}&q=75`, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 4;
            const mat = pics[i]!.material as THREE.MeshStandardMaterial;
            mat.map?.dispose();
            mat.map = tex;
            const img = tex.image as { width: number; height: number };
            fitTo(i, img.width, img.height);
        });
    };

    // Where the parchment and the picture sit in the frame: just behind the gilt slip's back.
    const backAt = new THREE.Matrix4().makeTranslation(0, 0, -0.02);
    const picAt = new THREE.Vector3(0, 0, -0.01);
    const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ];

    const plus = plusMarkers(count * 4);
    const numerals = Array.from({ length: count }, (_, i) => numeral(i));
    // The front frame's light, warm white.
    const light = new THREE.PointLight(0xfff0dc, 3, 6, 2);
    light.position.set(0.7, 0.1, 2.2);

    // Dust drifting up slowly past the pillar, wrapping round.
    const DUST = 90;
    const dustBase = new Float32Array(DUST * 4);
    for (let i = 0; i < DUST; i++) dustBase.set([(hash(i, 81) - 0.5) * 3.6, hash(i, 82), (hash(i, 83) - 0.5) * 2.4, 0.5 + hash(i, 84)], i * 4);
    const dustPos = new Float32Array(DUST * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: mats.soft, color: 0xfff1dc, size: 0.035, transparent: true, opacity: 0.75, depthWrite: false }));
    dust.frustumCulled = false;

    group.add(pillar, within, backing, light, dust, plus.points, ...pics, ...numerals);

    // Per frame, kept from the last frame drawn: where it is (for the pointer), and how lifted it is.
    const frameM = Array.from({ length: count }, () => new THREE.Matrix4());
    const shown = new Uint8Array(count);
    const lift = new Float32Array(count);
    let hovered = -1;

    // Scratch objects for every frame, so laying out the gallery allocates nothing.
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const v = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const inv = new THREE.Matrix4();
    const local = new THREE.Ray();
    const hit = new THREE.Vector3();
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
    const back = turn.clone().invert();
    const box = new THREE.Box3(new THREE.Vector3(-OPEN_W / 2 - BORDER, -OPEN_H / 2 - BORDER, -0.06), new THREE.Vector3(OPEN_W / 2 + BORDER, OPEN_H / 2 + BORDER, 0.08));
    let s = 0;

    const layout = (time: number) => {
        // Which frame is in front: 0 at the station's start, the last at its end.
        const c = dwell(s, count);
        let best = 0;
        within.scale.y = 7 + (MORE + c + 0.4) * GAP;
        for (let k = 0; k < courses; k++) {
            const d = k - MORE - c;
            front.setX(k, k >= MORE && k < MORE + count ? (1 - smooth(clamp01(Math.abs(d)))) * OUT : 0);
            pillar.setMatrixAt(k, m.makeTranslation(0, -d * GAP, 0).premultiply(wall));
        }
        pillar.instanceMatrix.needsUpdate = front.needsUpdate = true;
        stone.uniforms.uTime.value = time;
        for (let i = 0; i < count; i++) {
            const d = i - c; // above the front one < 0 < below it
            const ad = Math.abs(d);
            lift[i]! += ((i === hovered ? 1 : 0) - lift[i]!) * 0.14;
            const hl = lift[i]!;
            shown[i] = d > SHOWN[0] && d < SHOWN[1] ? 1 : 0;
            if (!shown[i]) {
                for (const mesh of [backing, ...body]) mesh.setMatrixAt(i, zero);
                pics[i]!.visible = numerals[i]!.visible = false;
                for (let k = 0; k < 4; k++) plus.show.setX(i * 4 + k, 0);
                continue;
            }
            if (!requested[i]) load(i);
            const f = 1 - smooth(clamp01(ad)); // 1 for the frame in front
            best = Math.max(best, f);
            // Flat on its stone, and out with it; under the pointer it comes off the stone toward the reader.
            p.set(0, -d * GAP, face + 0.035 + f * OUT + hl * 0.16);
            // Upright a little smaller, so it stays within its stone's height.
            frameM[i]!.compose(p, tall[i] ? turn : q.identity(), sc.setScalar((SIZE + hl * 0.04) * (tall[i] ? 0.85 : 1))).premultiply(wall);
            const F = frameM[i]!;
            v.setFromMatrixPosition(F);
            for (const mesh of body) mesh.setMatrixAt(i, F);
            backing.setMatrixAt(i, m.multiplyMatrices(F, backAt));
            const pic = pics[i]!;
            pic.visible = true;
            pic.matrix.copy(F).multiply(m.compose(picAt, tall[i] ? back : q.identity(), fit[i]!));
            // The front picture lit; those further off dimmer, as the mist takes them.
            (pic.material as THREE.MeshStandardMaterial).color.setHex(0xe9e6e0).multiplyScalar(0.62 + 0.38 * f + hl * 0.1);
            // The cold edge glow: a shimmer travelling up the pillar, a little on the front frame, full on hover.
            const idle = (Math.sin(v.y * 1.5 - time * 1.2) * 0.5 + 0.5) ** 3 * 0.25;
            giltGlow?.setX(i, idle + f * 0.15 + hl * 1.6);
            // igloo's hover: "+" markers at the frame's corners and its number beside it.
            corners.forEach(([cx, cy], k) => {
                v.set(cx! * (OPEN_W / 2 + BORDER + 0.06), cy! * (OPEN_H / 2 + BORDER + 0.06), 0.06).applyMatrix4(F);
                plus.pos.setXYZ(i * 4 + k, v.x, v.y, v.z);
                plus.show.setX(i * 4 + k, hl > 0.01 ? hl : 0);
            });
            const nm = numerals[i]!;
            nm.visible = hl > 0.01;
            nm.material.opacity = hl * 0.9;
            // At the frame's top left either way: turned, the frame's own x runs up.
            if (tall[i]) v.set(OPEN_W / 2 + BORDER + 0.16, OPEN_H / 2 + BORDER, 0.06);
            else v.set(-OPEN_W / 2 - BORDER, OPEN_H / 2 + BORDER + 0.16, 0.06);
            nm.position.copy(v.applyMatrix4(F));
        }
        for (const mesh of [backing, ...body]) mesh.instanceMatrix.needsUpdate = true;
        if (giltGlow) giltGlow.needsUpdate = true;
        plus.pos.needsUpdate = plus.show.needsUpdate = true;

        light.intensity = 2 + best * 1.5;

        for (let i = 0; i < DUST; i++) {
            const b = i * 4;
            const rise = (dustBase[b + 1]! + time * 0.025 * dustBase[b + 3]!) % 1;
            dustPos[i * 3] = dustBase[b]! + Math.sin(time * 0.3 + i) * 0.08;
            dustPos[i * 3 + 1] = FLOOR - 0.6 + rise * 3.2;
            dustPos[i * 3 + 2] = dustBase[b + 2]! + Math.cos(time * 0.25 + i * 1.3) * 0.08;
        }
        dustGeo.attributes.position!.needsUpdate = true;
    };
    layout(0);
    // The rest of the pictures once the opening is over, so none is fetched while the reader is already looking.
    const later = setTimeout(() => pics.forEach((_, i) => requested[i] || load(i)), 9000);

    return {
        dispose: () => clearTimeout(later),
        hovered: () => hovered >= 0,
        picked: () => hovered,
        group,
        parts: [],
        scrub: (val) => (s = val),
        tick: (time) => layout(time),
        // The pointer over a frame: the nearest drawn frame the ray passes through.
        point: (ray) => {
            hovered = -1;
            if (!ray) return;
            let near = Infinity;
            for (let i = 0; i < count; i++) {
                if (!shown[i]) continue;
                local.copy(ray).applyMatrix4(inv.copy(frameM[i]!).invert());
                if (!local.intersectBox(box, hit)) continue;
                const d = hit.applyMatrix4(frameM[i]!).distanceTo(ray.origin);
                if (d < near) {
                    near = d;
                    hovered = i;
                }
            }
        },
    };
}
