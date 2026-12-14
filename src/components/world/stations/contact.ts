import * as THREE from "three";
import { FLOOR, hash, Mats, Built, glowSprite, clamp01, keepShape, noiseTexture } from "../kit";
import { dais } from "../dais";
import { logoPoints, MOTE, RIM, SMOKE } from "./contact-extra";

const ss = THREE.MathUtils.smoothstep;

/** A tiling noise for the smoke, without mipmaps: the smoke reads it across a seam of its angle. */
function windTexture(seed: number) {
    const tex = noiseTexture(128, 4, 3, seed);
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    return tex;
}


/**
 * The end, as igloo ends: rings of curved stone segments round an open middle. Every segment answers to how near
 * the camera is, not to a clock: far off they hang scattered, each turned about its own axis and lost in the mist;
 * as the camera comes they close into rings, part a little, breathe, and their inner rims light electric blue-white;
 * as it passes through, the rings turn. Torn smoke circles round them.
 */
export function emblem(mats: Mats): Built {
    const group = new THREE.Group();
    const centre = new THREE.Group();
    centre.position.y = FLOOR + 2.4;
    group.add(centre);
    // Its own stone, so the rings can fade out of the mist without fading every other station's.
    const stone = mats.stone.clone();
    stone.transparent = true;
    stone.opacity = 0;
    const rings = [
        { r: 0.9, n: 5, th: 0.26 },
        { r: 1.5, n: 7, th: 0.32 },
        { r: 2.2, n: 9, th: 0.42 },
    ];
    type Seg = { mesh: THREE.Mesh; ring: number; mid: THREE.Vector3; dir: THREE.Vector3; from: THREE.Vector3; axis: THREE.Vector3; rand: [number, number, number] };
    const segs: Seg[] = [];
    const time0 = { value: 0 };
    const rims: THREE.ShaderMaterial[] = [];
    const ringGroups = rings.map((ring, ri) => {
        const rg = new THREE.Group();
        centre.add(rg);
        for (let j = 0; j < ring.n; j++) {
            const gap = 0.07;
            const a0 = (j / ring.n) * Math.PI * 2 + gap;
            const a1 = ((j + 1) / ring.n) * Math.PI * 2 - gap;
            const shape = new THREE.Shape();
            shape.absarc(0, 0, ring.r + ring.th / 2, a0, a1, false);
            shape.absarc(0, 0, ring.r - ring.th / 2, a1, a0, true);
            const depth = ring.th * 0.9;
            const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2, curveSegments: 12 });
            const ma = (a0 + a1) / 2;
            const mid = new THREE.Vector3(Math.cos(ma) * ring.r, Math.sin(ma) * ring.r, 0);
            // Centred on itself, so it can turn about its own middle while it hangs apart.
            geo.translate(-mid.x, -mid.y, -depth / 2);
            const mesh = new THREE.Mesh(geo, stone);
            mesh.castShadow = mesh.receiveShadow = true;
            rg.add(mesh);
            segs.push({
                mesh,
                ring: ri,
                mid,
                dir: mid.clone().normalize(),
                from: new THREE.Vector3(Math.cos(ma) * (2 + hash(j, ri) * 3), Math.sin(ma) * (2 + hash(j, ri, 1) * 3), (hash(j, ri, 2) - 0.5) * 8),
                axis: new THREE.Vector3(hash(j, ri, 3) - 0.5, hash(j, ri, 4) - 0.5, hash(j, ri, 5) - 0.5).normalize(),
                rand: [hash(j, ri, 6), hash(j, ri, 7), hash(j, ri, 8)],
            });
        }
        const rimMat = new THREE.ShaderMaterial({
            ...RIM,
            uniforms: { uTime: time0, uGlow: { value: 0 } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        rims.push(rimMat);
        rg.add(new THREE.Mesh(new THREE.TorusGeometry(ring.r - ring.th / 2 - 0.025, 0.016, 6, 160), rimMat));
        return rg;
    });
    // Torn smoke circling the rings, each a flat ribbon a little tilted.
    const wind = { value: windTexture(11) };
    const smokes = [
        { r0: 2.5, r1: 3.7, tilt: 0.25, spin: 0.05 },
        { r0: 3.3, r1: 4.9, tilt: -0.2, spin: -0.035 },
    ].map((s) => {
        const mat = new THREE.ShaderMaterial({
            ...SMOKE,
            uniforms: { uNoise: wind, uTime: time0, uOpacity: { value: 0 }, uR0: { value: s.r0 }, uR1: { value: s.r1 } },
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(new THREE.RingGeometry(s.r0, s.r1, 128, 4), mat);
        mesh.rotation.x = s.tilt;
        centre.add(mesh);
        return { mesh, mat, spin: s.spin };
    });
    // In the middle: two hairline rings of light (no cloud: the gates stand open, the way through clear).
    const haloMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8f0ff).multiplyScalar(2.2), transparent: true, opacity: 0 });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.012, 6, 128), haloMat);
    const halo2Mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe8f0ff).multiplyScalar(1.6), transparent: true });
    const halo2 = new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.01, 6, 128), halo2Mat);
    const light = new THREE.PointLight(0xeef3ff, 6, 8, 2);
    // Where the camera is, read as the outer hairline is drawn: the rings answer to its distance.
    halo2.frustumCulled = false;
    const camWorld = new THREE.Vector3();
    let seen = false;
    halo2.onBeforeRender = (_r, _s, camera) => {
        camWorld.setFromMatrixPosition(camera.matrixWorld);
        seen = true;
    };
    centre.add(halo, halo2, light);
    const cam = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const ringGlow = new Float32Array(rings.length);
    return {
        group,
        parts: [],
        tick: (time) => {
            time0.value = time;
            if (seen) {
                cam.copy(camWorld);
                centre.worldToLocal(cam);
            } else cam.set(0, 0, 99);
            const d0 = cam.length();
            ringGlow.fill(0);
            for (const sg of segs) {
                const d = cam.distanceTo(sg.mid);
                const near = 1 - ss(d, 3, 12);
                const far = 1 - near;
                const lit = ss(near, 0.6, 0.85);
                const [rx, ry, rz] = sg.rand;
                // Lit pieces part a little from the ring and breathe, each on its own beat.
                const part = lit * (0.075 + 0.075 * rz) + ry * lit * Math.sin(rx * 5 + time * 0.5 + (sg.mid.x + sg.mid.y) * 15) * 0.05;
                sg.mesh.position.copy(sg.mid).addScaledVector(sg.from, far * far).addScaledVector(sg.dir, part);
                sg.mesh.quaternion.copy(q.setFromAxisAngle(sg.axis, far * 1.8));
                ringGlow[sg.ring]! += lit / rings[sg.ring]!.n;
            }
            // The rings turn slowly, and further as the camera passes through them.
            const pass1 = 1 - ss(d0, 0, 5);
            const pass2 = 1 - ss(d0, 0, 8);
            ringGroups.forEach((rg, i) => {
                const sign = i % 2 ? -1 : 1;
                rg.rotation.set(0, pass1 * Math.PI * 0.15 * sign, time * 0.08 * sign * (1 + i * 0.4) + pass2 * Math.PI * 0.3 * sign);
                rims[i]!.uniforms.uGlow!.value = ringGlow[i]! * ARRIVE.value;
            });
            // Thinned by the mist, and not there at all until the camera has begun to turn down to it.
            stone.opacity = (1 - ss(d0, 13, 21)) * ARRIVE.value;
            halo2Mat.opacity = ARRIVE.value;
            group.visible = ARRIVE.value > 0;
            smokes.forEach((s) => {
                s.mat.uniforms.uOpacity!.value = (1 - ss(d0, 7, 16)) * ARRIVE.value;
                s.mesh.rotation.z = time * s.spin;
            });
            halo.rotation.x = Math.sin(time * 0.5) * 0.2;
            halo2.rotation.y = Math.sin(time * 0.4) * 0.25;
            const lit = ss(1 - ss(d0, 3, 12), 0.6, 0.85);
            haloMat.opacity = lit * ARRIVE.value;
            light.intensity = 6 * haloMat.opacity;
        },
    };
}

/** Which mark each [data-logo] in the contact panel asks the motes for; 0 is the keep. */
const LOGO_INDEX: Record<string, number> = { email: 0, linkedin: 1, instagram: 2 };

/**
 * Where the floor and its plinth lie, in the contact station's own space: deep below the last writing station (which
 * stands 12 nearer along the path, at z = 12, its camera near z = 17), so the way into the end is straight down from
 * just behind its camera, clear of the writing desk.
 */
export const STAGE = new THREE.Vector3(0, -36, 19);
/**
 * The three gates of the way in: rings lying flat one above the other between the writing station and the floor
 * far below, facing up. The camera only has to look down from the writing station, then comes down through all three.
 */
export const PORTALS = [30, 22, 14].map((y) => new THREE.Vector3(0, STAGE.y + FLOOR + y, STAGE.z));
/** How high the mark's middle stands over the floor, in the stage's own space. */
const MARK_Y = FLOOR + 1.7;
/** How much larger the floor is than the other stations'. */
const WIDE = 1.7;
/** The middle of the mark standing on the plinth, where the camera comes to rest looking (station space). */
export const MARK_CENTRE = new THREE.Vector3(0, STAGE.y + MARK_Y, STAGE.z);
const LEAN = 0.12;
/** How far through the portal the camera is, 0 (not yet) to 1, set by World.tsx each frame: the floor and the mark are there only past the rings. */
export const THROUGH = { value: 0 };
/** How far the gates have come out of the mist, 0 to 1, set by World.tsx as the camera turns from the last book to them. */
export const ARRIVE = { value: 0 };

/**
 * The end, under three gates: rings of stone (emblem) lying flat one above the other high over it, each pulling
 * itself together out of scattered pieces as the camera comes near (so, as the reader scrolls), and the camera comes
 * down through all three; below the last lies a round stone floor, where motes of light stand in the mark
 * of a way to reach me: an envelope, or LinkedIn's or Instagram's while its link is pointed at. Each mote is held to its place by a spring, stirred by a flowing noise and pushed by
 * the pointer, as igloo's particle creatures are.
 */
export function motes(mats: Mats, phone: boolean): Built {
    const group = new THREE.Group();
    // emblem() stands its rings FLOOR + 2.4 above its own origin, facing +z; each gate is laid flat, facing up, and
    // turned a little differently about its own middle (a holder there), so the camera's drop runs through every centre.
    const gates = PORTALS.map((c, i) => {
        const gate = emblem(mats);
        const holder = new THREE.Group();
        holder.position.copy(c);
        holder.rotation.set(-Math.PI / 2, 0, i * 0.9);
        gate.group.position.y = -(FLOOR + 2.4);
        holder.add(gate.group);
        group.add(holder);
        return gate;
    });
    // The floor, its plinth and the motes, past the last gate.
    const stage = new THREE.Group();
    stage.position.copy(STAGE);
    group.add(stage);
    const n = phone ? 4000 : 8000;
    const shape = keepShape();
    const keep = new Float32Array(n * 3);
    const start = new Float32Array(n * 3);
    const delay = new Float32Array(n);
    const spin = new Float32Array(n);
    const flare = new Float32Array(n);
    const v = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < n; i++) {
        const b = shape[Math.floor(Math.random() * shape.length)]!;
        // A point on the block's surface: one face, anywhere on it.
        const face = Math.floor(Math.random() * 3);
        const u = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
        u[face] = Math.random() < 0.5 ? -0.5 : 0.5;
        v.set(u[0]! * b.w, u[1]! * b.h, u[2]! * b.d).applyAxisAngle(up, b.ry ?? 0);
        keep.set([(b.x + v.x) * 1.25, (b.y + v.y - FLOOR) * 1.25 + FLOOR + 0.3, (b.z + v.z) * 1.25], i * 3);
        // Before they gather: a loose cloud over the plinth, as igloo's cloud lies on its floor seen from above.
        const r = Math.cbrt(Math.random()) * 1.7;
        const a = Math.random() * Math.PI * 2;
        const c = Math.acos(Math.random() * 2 - 1);
        start.set([Math.sin(c) * Math.cos(a) * r, Math.cos(c) * r * 0.7 + MARK_Y, Math.sin(c) * Math.sin(a) * r], i * 3);
        delay[i] = Math.random();
        // Each mote swirls its own way round the middle while it changes shape, and flies out by its own amount.
        spin[i] = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 1.2);
        flare[i] = 0.2 + Math.random() * 0.8;
    }
    // The shapes in the order the page reaches them. A mark the canvas cannot give stays the keep.
    // The marks, lying on the floor face up, in the order of the panel's arrows. One the canvas cannot give stays the keep.
    const shapes = (["email", "linkedin", "instagram"] as const).map((l) => {
        const out = keep.slice();
        logoPoints(l, n, out, 2.6, MARK_Y - 1.3);
        // Leaning back, to face the camera that looks down on it.
        for (let i = 0; i < n; i++) {
            const y = out[i * 3 + 1]! - MARK_Y;
            const z = out[i * 3 + 2]!;
            out[i * 3 + 1] = MARK_Y + y * Math.cos(LEAN) + z * Math.sin(LEAN);
            out[i * 3 + 2] = z * Math.cos(LEAN) - y * Math.sin(LEAN);
        }
        return out;
    });
    const from = start.slice();
    const home = start.slice(); // where each mote is drawn to now; kept so a new shape starts from here
    const pos = start.slice();
    const vel = new Float32Array(n * 3);
    const speed = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
    const moteMat = new THREE.ShaderMaterial({
        ...MOTE,
        uniforms: { uSize: { value: 0.052 }, uHeight: { value: 1000 }, uOpacity: { value: 0.95 }, uWhite: { value: 1 }, uMid: { value: MARK_Y } },
        transparent: true,
    });
    const points = new THREE.Points(geo, moteMat);
    points.frustumCulled = false;
    // The motes are sized in pixels of the buffer they are drawn into, read as they are drawn.
    const buf = new THREE.Vector2();
    points.onBeforeRender = (renderer) => {
        moteMat.uniforms.uHeight!.value = renderer.getDrawingBufferSize(buf).y;
    };
    const glow = glowSprite(mats, 0xffffff, 4, 0.12);
    glow.position.y = MARK_Y;

    // The floor under the portal: the same round of cut stone as the stations before it, wider. Dark, under the
    // pale mist the mark stands against.
    const floor = dais(phone);
    floor.mesh.scale.setScalar(WIDE);
    floor.mesh.position.y = FLOOR - 0.14 * WIDE;
    stage.add(floor.mesh, points, glow);
    let gathered = false;

    // The mark asked for: the envelope, or that of the link under the pointer (or keyboard focus) while it is held.
    let hover = -1;
    // On a touch screen, which has nothing to point with, the arrows round the mark choose it (Contact.tsx).
    let chosen = 0;
    let listening = false;
    // Every listener on the page goes with the station (dispose), so a rebuilt world does not leave old ones behind.
    const off = new AbortController();
    const signal = off.signal;
    const listen = () => {
        listening = true;
        // One listener on the document rather than one per link: it also finds links mounted later.
        const over = (e: Event) => {
            const el = (e.target as Element | null)?.closest?.("[data-logo]");
            hover = el ? (LOGO_INDEX[el.getAttribute("data-logo") ?? ""] ?? -1) : -1;
        };
        document.addEventListener("pointerover", over, { signal });
        document.addEventListener("focusin", over, { signal });
        document.addEventListener(
            "pointerout",
            (e) => {
                if (!e.relatedTarget) hover = -1;
            },
            { signal },
        );
        document.addEventListener("focusout", () => (hover = -1), { signal });
    };
    // Heard from the start, not on the first frame, so an arrow pressed before the station is drawn still counts.
    window.addEventListener(
        "contact-logo",
        (e) => {
            hover = -1; // a link touched before no longer holds the mark
            chosen = (e as CustomEvent<number>).detail;
        },
        { signal },
    );
    // The change under way: from the homes held when it began (from) to shapes[to], starting at t0.
    let to = 0;
    let t0 = 0.3;
    let spread = 1.6;
    let dur = 1.8;
    let last = -1;
    let ray: THREE.Ray | null = null;
    const stageRay = new THREE.Ray();
    const R = 0.75; // how far round the pointer's line of sight the motes give way
    const SPRING = 0.04; // firm, so the faster buzz still keeps the mark crisp
    const FRICTION = 0.84;
    const CURL = 0.0008;
    const JITTER = 0.0015; // a random kick every frame: the buzz that keeps every mote alive
    return {
        group,
        parts: [],
        tick: (time, t) => {
            if (!listening) listen();
            gates.forEach((g) => g.tick?.(time, t));
            // Nothing of the floor or the motes is in view before the camera turns to them: no need to move them.
            if (!gathered && THROUGH.value <= 0 && time !== 0) {
                stage.visible = false;
                return;
            }
            stage.visible = true;
            const goal = hover >= 0 ? hover : chosen;
            // The motes wait scattered until the camera comes through the rings, then gather into the mark.
            if (!gathered) {
                if (THROUGH.value > 0.3 || time === 0) {
                    gathered = true;
                    from.set(start);
                    to = goal;
                    t0 = t;
                    spread = 1.2;
                    dur = 2;
                }
            } else if (goal !== to) {
                from.set(home);
                to = goal;
                t0 = t;
                spread = 0.5;
                dur = 1.3;
            }
            const tgt = shapes[to]!;
            // World holds time at 0 when motion is reduced: then each shape is simply there.
            const still = time === 0;
            // The step in sixtieths of a second, so the springs feel the same at any frame rate.
            const fs = last < 0 ? 1 : Math.min(3, Math.max(0, (time - last) * 60));
            last = time;
            const fr = FRICTION ** fs;
            const ox = ray ? ray.origin.x : 0;
            const oy = ray ? ray.origin.y : 0;
            const oz = ray ? ray.origin.z : 0;
            const dx = ray ? ray.direction.x : 0;
            const dy = ray ? ray.direction.y : 0;
            const dz = ray ? ray.direction.z : 0;
            const tc = time * 1.1;
            for (let i = 0; i < n; i++) {
                const j = i * 3;
                const k = still ? 1 : clamp01((t - t0 - delay[i]! * spread) / dur);
                const e = k * k * (3 - 2 * k);
                let hx = from[j]! + (tgt[j]! - from[j]!) * e;
                let hy = from[j + 1]! + (tgt[j + 1]! - from[j + 1]!) * e;
                let hz = from[j + 2]! + (tgt[j + 2]! - from[j + 2]!) * e;
                if (k > 0 && k < 1) {
                    // Midway the homes swirl round the middle and loosen outward, then settle into the new shape.
                    const b = 4 * k * (1 - k);
                    const a = b * spin[i]!;
                    const ca = Math.cos(a);
                    const sa = Math.sin(a);
                    const r = 1 + b * flare[i]! * 0.5;
                    const x0 = hx;
                    hx = (x0 * ca - hz * sa) * r;
                    hz = (x0 * sa + hz * ca) * r;
                    hy += b * flare[i]! * 0.8; // lifted off the floor while they turn, never through it
                }
                home[j] = hx;
                home[j + 1] = hy;
                home[j + 2] = hz;
                if (still) {
                    pos[j] = hx;
                    pos[j + 1] = hy;
                    pos[j + 2] = hz;
                    speed[i] = 0;
                    continue;
                }
                const px = pos[j]!;
                const py = pos[j + 1]!;
                const pz = pos[j + 2]!;
                // A flowing stir that neither gathers nor spreads the motes: each axis moved only by the other two.
                // As igloo's creatures: never still. Every mote buzzes at random and is stirred by its own eddy; now and
                // then one works loose (the spring slackens, the stir grows), drifts off, and is pulled back into the mark.
                const ph = delay[i]! * 6.283;
                const loose = Math.max(0, Math.sin(tc * 0.3 + ph * 5)) ** 14;
                const pull = SPRING * (1 - loose * 0.88);
                const stir = CURL * (1 + loose * 6);
                let ax = (hx - px) * pull + (Math.sin(py * 3.1 + tc * 1.7 + ph) + Math.sin(pz * 2.3 - tc * 1.3)) * stir + (Math.random() - 0.5) * JITTER;
                let ay = (hy - py) * pull + (Math.sin(pz * 2.9 + tc * 1.5 + ph) + Math.sin(px * 3.3 + tc * 0.9)) * stir + (Math.random() - 0.5) * JITTER;
                let az = (hz - pz) * pull + (Math.sin(px * 2.7 - tc * 1.6 + ph) + Math.sin(py * 3.5 + tc * 1.1)) * stir + (Math.random() - 0.5) * JITTER;
                // Motes near the pointer's line of sight are pushed aside; the spring brings them back.
                if (ray) {
                    const wx = px - ox;
                    const wy = py - oy;
                    const wz = pz - oz;
                    const along = Math.max(0, wx * dx + wy * dy + wz * dz);
                    const cx = wx - dx * along;
                    const cy = wy - dy * along;
                    const cz = wz - dz * along;
                    const d = Math.sqrt(cx * cx + cy * cy + cz * cz);
                    if (d < R) {
                        const f = ((1 - d / R) ** 2 * 0.012) / (d + 1e-4);
                        ax += cx * f;
                        ay += cy * f;
                        az += cz * f;
                    }
                }
                const vx = vel[j]! * fr + ax * fs;
                const vy = vel[j + 1]! * fr + ay * fs;
                const vz = vel[j + 2]! * fr + az * fs;
                vel[j] = vx;
                vel[j + 1] = vy;
                vel[j + 2] = vz;
                pos[j] = px + vx * fs;
                pos[j + 1] = py + vy * fs;
                pos[j + 2] = pz + vz * fs;
                speed[i] = Math.sqrt(vx * vx + vy * vy + vz * vz);
            }
            geo.attributes.position!.needsUpdate = true;
            geo.attributes.aSpeed!.needsUpdate = true;
            // White as they first gather, then their own grey-blue.
            moteMat.uniforms.uWhite!.value = still ? 0 : 1 - clamp01(t / 3);
            (glow.material as THREE.SpriteMaterial).opacity = 0.12 * clamp01(t / 2);
            // The floor and the motes are there once the camera is through the portal.
            const lit = time === 0 ? 1 : THROUGH.value;
            floor.mesh.material.opacity = lit;
            floor.uniforms.uTime.value = time;
            moteMat.uniforms.uOpacity!.value = 0.95 * lit;
            points.visible = glow.visible = floor.mesh.visible = lit > 0.002;
        },
        dispose: () => off.abort(),
        // The pointer's ray comes in the station's space; the motes live on the stage, further on.
        point: (r) => {
            ray = r ? stageRay.copy(r) : null;
            if (ray) ray.origin.sub(STAGE);
        },
    };
}
