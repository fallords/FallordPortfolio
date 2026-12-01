import * as THREE from "three";
import { FLOOR, hash, smooth, clamp01, Mats, Built, glowSprite } from "../kit";
import {
    OPEN_W, OPEN_H, BORDER, parseList, frameGeometry, giltGeometry, sealGeometry, ribbonGeometry, withGlow, imageMaterial, nameCard,
    smokeRibbons, sealMotes, plusMarkers, numeral,
} from "./certs-extra";

/*
 * The gallery of certificates. Each certificate hangs in the mist in a carved oak frame with a gilt fillet, on two
 * iron chains, a red wax seal on ribbons at its lower corner; the picture itself sits inside, a little parchment-tinted
 * and darkened toward its edges. A certificate with no picture shows a parchment card with its name. The frames hang
 * one above another: as the reader scrolls through the station they rise past one at a time, bottom to top, like
 * turning the leaves of a book; the one in front comes forward, larger and lit, the others tip back and sink into the
 * mist. Smoke ribbons drift through, motes rise from the front seal as small lit spheres. Hovering a frame lifts and
 * turns it to the reader, lights its gilt and seal blue-white, and sets igloo's "+" markers at its corners with its
 * number in roman numerals. Everything but the hover is a pure function of the scroll (s) and the clock.
 */

const GAP = 1.45; // between one frame and the next, up the gallery
const SHOWN = 2.6; // frames further than this (in frames) from the front one are not drawn
const CHAIN = 10; // links in each of a frame's two chains
const LINK = 0.085;

export function seals(mats: Mats, n: number, el?: HTMLElement): Built {
    const group = new THREE.Group();
    const images = parseList(el?.dataset.images);
    const names = parseList(el?.dataset.names);
    const count = Math.max(1, Math.min(16, images.length || names.length || n));

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: 0.72, bumpMap: mats.cloth, bumpScale: 1.2 });
    const giltGeo = giltGeometry();
    const giltMat = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.85, roughness: 0.35 });
    const giltGlow = withGlow(giltMat, giltGeo, count);
    const sealGeo = sealGeometry();
    const waxMat = new THREE.MeshPhysicalMaterial({ color: 0x7a120e, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    const waxGlow = withGlow(waxMat, sealGeo, count);
    const frames = new THREE.InstancedMesh(frameGeometry(), frameMat, count);
    const gilt = new THREE.InstancedMesh(giltGeo, giltMat, count);
    // The parchment behind the picture, showing round it when the picture's shape is not the frame's.
    const backing = new THREE.InstancedMesh(new THREE.PlaneGeometry(OPEN_W, OPEN_H), new THREE.MeshStandardMaterial({ color: 0xe6d8b8, roughness: 0.9, bumpMap: mats.cloth, bumpScale: 0.5 }), count);
    const sealMesh = new THREE.InstancedMesh(sealGeo, waxMat, count);
    const ribbons = new THREE.InstancedMesh(ribbonGeometry(), new THREE.MeshStandardMaterial({ color: 0x5e1a16, roughness: 0.75, side: THREE.DoubleSide }), count);
    const links = new THREE.InstancedMesh(new THREE.TorusGeometry(0.03, 0.007, 6, 12).scale(1, 1.5, 1), mats.dark, count * 2 * CHAIN);
    for (const mesh of [frames, gilt, backing, sealMesh, ribbons, links]) {
        mesh.castShadow = true;
        mesh.frustumCulled = false; // the frames travel far from where the instances' bounds were taken
    }

    // The pictures: one mesh each (each has its own texture). The name card shows until the picture has loaded.
    const plane = new THREE.PlaneGeometry(OPEN_W * 0.94, OPEN_H * 0.94);
    const fit = Array.from({ length: count }, () => new THREE.Vector3(1, 1, 1));
    const fitTo = (i: number, w: number, h: number) => {
        // Contained in the opening, never cropped: a certificate must be read whole.
        const a = w / h;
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
        loader.load(url, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = 4;
            const mat = pics[i]!.material as THREE.MeshStandardMaterial;
            mat.map?.dispose();
            mat.map = tex;
            mat.needsUpdate = true;
            const img = tex.image as { width: number; height: number };
            fitTo(i, img.width, img.height);
        });
    };

    // Where each part sits on its frame.
    const at = (x: number, y: number, z: number, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
    const backAt = at(0, 0, -0.02);
    const picAt = new THREE.Vector3(0, 0, -0.01);
    const sealAt = at(OPEN_W / 2 + BORDER * 0.2, -OPEN_H / 2 - BORDER * 0.25, 0.085, -0.3);
    const ribbonAt = at(OPEN_W / 2 + BORDER * 0.2, -OPEN_H / 2 - BORDER * 0.3, 0.07, -0.1);
    const linkAt: THREE.Matrix4[] = [];
    for (const side of [-1, 1])
        for (let k = 0; k < CHAIN; k++) {
            const m = at(side * OPEN_W * 0.36, OPEN_H / 2 + BORDER + 0.02 + k * LINK, 0);
            // Each link turned a quarter from the last, as chain hangs.
            if (k % 2) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
            linkAt.push(m);
        }
    const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
    ];

    const motes = sealMotes(110);
    const smoke = smokeRibbons();
    const plus = plusMarkers(count * 4);
    const numerals = Array.from({ length: count }, (_, i) => numeral(i));
    // The front frame's light, warm white; and igloo's cold accent, a pale blue haze behind (a sprite, not a light).
    const light = new THREE.PointLight(0xfff0dc, 3, 6, 2);
    light.position.set(0.7, 0.1, 2.2);
    const haze = glowSprite(mats, 0xcfe0ff, 3.6, 0.16);
    haze.position.set(0.3, -0.3, -1.2);

    // Dust drifting up slowly through the gallery, wrapping round.
    const DUST = 90;
    const dustBase = new Float32Array(DUST * 4);
    for (let i = 0; i < DUST; i++) dustBase.set([(hash(i, 81) - 0.5) * 3.6, hash(i, 82), (hash(i, 83) - 0.5) * 2.4, 0.5 + hash(i, 84)], i * 4);
    const dustPos = new Float32Array(DUST * 3);
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: mats.soft, color: 0xfff1dc, size: 0.035, transparent: true, opacity: 0.75, depthWrite: false }));
    dust.frustumCulled = false;

    group.add(frames, gilt, backing, sealMesh, ribbons, links, light, haze, dust, smoke.mesh, motes.points, plus.points, ...pics, ...numerals);

    // Per frame, kept from the last frame drawn: where it is (for the pointer), and how lifted it is.
    const frameM = Array.from({ length: count }, () => new THREE.Matrix4());
    const shown = new Uint8Array(count);
    const lift = new Float32Array(count);
    let hovered = -1;

    // Scratch objects for every frame, so laying out the gallery allocates nothing.
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const v = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const inv = new THREE.Matrix4();
    const local = new THREE.Ray();
    const hit = new THREE.Vector3();
    const box = new THREE.Box3(new THREE.Vector3(-OPEN_W / 2 - BORDER, -OPEN_H / 2 - BORDER, -0.06), new THREE.Vector3(OPEN_W / 2 + BORDER, OPEN_H / 2 + BORDER, 0.08));
    let s = 0;

    const layout = (time: number) => {
        // Which frame is in front: 0 at the station's start, the last at its end.
        const c = s * (count - 1);
        let front = 0;
        let best = 0;
        for (let i = 0; i < count; i++) {
            const d = i - c; // above the front one < 0 < below it
            const ad = Math.abs(d);
            lift[i]! += ((i === hovered ? 1 : 0) - lift[i]!) * 0.14;
            const hl = lift[i]!;
            shown[i] = ad < SHOWN ? 1 : 0;
            if (!shown[i]) {
                for (const mesh of [frames, gilt, backing, sealMesh, ribbons]) mesh.setMatrixAt(i, zero);
                for (let k = 0; k < 2 * CHAIN; k++) links.setMatrixAt(i * 2 * CHAIN + k, zero);
                pics[i]!.visible = numerals[i]!.visible = false;
                for (let k = 0; k < 4; k++) plus.show.setX(i * 4 + k, 0);
                continue;
            }
            if (!requested[i]) load(i);
            const f = 1 - smooth(clamp01(ad)); // 1 for the frame in front
            if (f > best) {
                best = f;
                front = i;
            }
            // Rising past like a leaf turned up: the ones gone by tip back at the top, the ones to come tip forward,
            // both sink back into the mist; the front one comes forward. Each sways a little on its chains.
            p.set(0.35 + Math.sin(i * 2.3) * 0.12 * (1 - f), -0.45 - d * GAP + hl * 0.08, 0.6 * f - Math.min(ad, 2) * 0.45 + hl * 0.3);
            e.set(THREE.MathUtils.clamp(d * 0.4, -0.7, 0.7) * (1 - hl) + Math.sin(time * 0.5 + i) * 0.015, 0.4 - (1 - f) * 0.12 * Math.sign(d) * (1 - hl), Math.sin(time * 0.6 + i * 1.7) * 0.02 * (1 - hl));
            q.setFromEuler(e);
            const k0 = 0.6 + 0.3 * f + hl * 0.05;
            frameM[i]!.compose(p, q, sc.setScalar(k0));
            const F = frameM[i]!;
            frames.setMatrixAt(i, F);
            gilt.setMatrixAt(i, F);
            backing.setMatrixAt(i, m.multiplyMatrices(F, backAt));
            sealMesh.setMatrixAt(i, m.multiplyMatrices(F, sealAt));
            ribbons.setMatrixAt(i, m.multiplyMatrices(F, ribbonAt));
            for (let k = 0; k < 2 * CHAIN; k++) links.setMatrixAt(i * 2 * CHAIN + k, m.multiplyMatrices(F, linkAt[k]!));
            const pic = pics[i]!;
            pic.visible = true;
            pic.matrix.copy(F).multiply(m.compose(picAt, q.identity(), fit[i]!));
            // The front picture lit; those further off dimmer, as the mist takes them.
            (pic.material as THREE.MeshStandardMaterial).color.setHex(0xf6ecd8).multiplyScalar(0.62 + 0.38 * f + hl * 0.1);
            // The cold edge glow: a shimmer travelling up the gallery, a little on the front frame, full on hover.
            const idle = (Math.sin(p.y * 1.5 - time * 1.2) * 0.5 + 0.5) ** 3 * 0.25;
            giltGlow.setX(i, idle + f * 0.15 + hl * 1.6);
            waxGlow.setX(i, idle * 0.6 + hl * 1.4);
            // igloo's hover: "+" markers at the frame's corners and its number beside it.
            corners.forEach(([cx, cy], k) => {
                v.set(cx! * (OPEN_W / 2 + BORDER + 0.06), cy! * (OPEN_H / 2 + BORDER + 0.06), 0.06).applyMatrix4(F);
                plus.pos.setXYZ(i * 4 + k, v.x, v.y, v.z);
                plus.show.setX(i * 4 + k, hl > 0.01 ? hl : 0);
            });
            const nm = numerals[i]!;
            nm.visible = hl > 0.01;
            nm.material.opacity = hl * 0.9;
            nm.position.copy(v.set(-OPEN_W / 2 - BORDER, OPEN_H / 2 + BORDER + 0.16, 0.06).applyMatrix4(F));
        }
        for (const mesh of [frames, gilt, backing, sealMesh, ribbons, links]) mesh.instanceMatrix.needsUpdate = true;
        giltGlow.needsUpdate = waxGlow.needsUpdate = true;
        plus.pos.needsUpdate = plus.show.needsUpdate = true;

        // Motes rise from the front frame's seal.
        motes.uniforms.uOrigin.value.setFromMatrixPosition(m.multiplyMatrices(frameM[front]!, sealAt));
        motes.uniforms.uStrength.value = best * 0.55;
        motes.uniforms.uTime.value = time;
        light.intensity = 2 + best * 1.5;

        // Smoke drifts down through the rising gallery, so the reader feels carried up through it.
        smoke.uniforms.uTime.value = time;
        smoke.uniforms.uFade.value = 0.35 + Math.sin(s * Math.PI) * 0.3;
        smoke.mesh.position.y = -s * 1.4;
        smoke.mesh.rotation.y = time * 0.04 + s * 0.6;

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

    return {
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
