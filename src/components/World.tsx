"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "./world.css";

/*
 * One 3D world behind every section after the hero, after igloo.inc, in the site's dark and green: a single canvas
 * fixed to the screen and a path running into a foggy land. Every block of the page marked `data-world` is a
 * station on the path, a cluster of ice blocks (see FORMS) standing on the side named by `data-side`; as the page scrolls (natively, nothing is held), the camera glides from one station to the next over
 * the land, dust streaming past. The station near the camera carries callouts drawn to it, as igloo labels its
 * pieces: its code (`data-label`), its name (`data-name`) and a readout (`data-meta`); the corners read where along
 * the path the reader is. Moving fast, the picture splits into its colours for a moment. The lines glow (bloom).
 *
 * `data-world` names the station's form (FORMS); anything unknown builds the dome.
 */

/*
 * How fast the page is being scrolled, smoothed and settling back to 0 when it stops: about -1 to 1 (a brisk flick
 * reads near 1, down the page positive). Every 3D drawing spins and leans with it, so the page answers the scroll.
 */
let scrollV = 0;
let scrollAt = 0;
let lastY = 0;
let lastT = 0;
if (typeof window !== "undefined") {
    lastY = window.scrollY;
    window.addEventListener(
        "scroll",
        () => {
            const now = performance.now();
            const dt = Math.max(16, now - lastT);
            const v = (window.scrollY - lastY) / dt; // px per ms
            lastY = window.scrollY;
            lastT = now;
            scrollV += (Math.max(-1, Math.min(1, v / 3)) - scrollV) * 0.35;
            scrollAt = now;
        },
        { passive: true },
    );
}

/** The scroll's speed now (see above), easing to 0 once the page has been still a moment. */
export function scrollSpeed() {
    // Motion turned down: the drawings do not answer the scroll.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
    const idle = (performance.now() - scrollAt) / 1000;
    return idle > 0.05 ? scrollV * Math.exp(-(idle - 0.05) * 4) : scrollV;
}

const GAP = 12; // between stations along the path
const NEAR = 6.5; // how far in front of its station the camera stands when the block is centred
const GROUND = 0x06100b;

/* The colours split sideways by `uAmount`, more in some rows than others, the way igloo's scenes glitch between. */
const SplitShader = {
    uniforms: { tDiffuse: { value: null }, uAmount: { value: 0 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uAmount;
uniform float uTime;
varying vec2 vUv;
float rnd(float x) { return fract(sin(x * 91.3) * 47453.5); }
void main() {
    float row = floor(vUv.y * 40.0 + floor(uTime * 12.0) * 7.0);
    float jag = (rnd(row) - 0.5) * step(0.7, rnd(row + 3.1)) * uAmount * 0.06;
    vec2 o = vec2(0.004 * uAmount + jag, 0.0);
    vec2 uv = vUv + vec2(jag, 0.0);
    gl_FragColor = vec4(texture2D(tDiffuse, uv + o).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - o).b, 1.0);
}`,
};

/*
 * A station is not a picture of anything: it is a cluster of blocks of ice, scattered in the air, that fly together
 * into a form as the camera arrives, the way igloo's blocks build its igloo. Each part of the page has its own form;
 * a few blocks are lit from inside and glow.
 */
type V3 = [number, number, number];
const FORMS: Record<string, () => V3[]> = {
    // A tower, tapering as it rises.
    cv: () => {
        const out: V3[] = [];
        for (let y = 0; y < 9; y++) {
            const n = y < 6 ? 3 : 2;
            for (let x = 0; x < n; x++) for (let z = 0; z < n; z++) out.push([(x - (n - 1) / 2) * 0.36, y * 0.34 - 1.4, (z - (n - 1) / 2) * 0.36]);
        }
        return out;
    },
    // An arch, two blocks deep.
    sera: () => {
        const out: V3[] = [];
        for (let i = 0; i <= 16; i++) {
            const a = (i / 16) * Math.PI;
            for (const z of [-0.18, 0.18]) out.push([Math.cos(a) * 1.45, Math.sin(a) * 1.45 - 0.7, z]);
        }
        return out;
    },
    // A wall, curving a little, with gaps.
    wearable: () => {
        const out: V3[] = [];
        for (let y = 0; y < 6; y++)
            for (let x = 0; x < 9; x++) {
                if ((x * 7 + y * 3) % 11 === 0) continue;
                const t = (x - 4) * 0.36 + (y % 2) * 0.18;
                out.push([t, y * 0.34 - 0.9, -t * t * 0.18]);
            }
        return out;
    },
    // Stairs, climbing.
    roles: () => {
        const out: V3[] = [];
        for (let step = 0; step < 6; step++) for (let h = 0; h <= step; h++) for (const z of [-0.18, 0.18]) out.push([(step - 2.5) * 0.42, h * 0.34 - 1.1, z]);
        return out;
    },
    // A ring standing on edge.
    capabilities: () => {
        const out: V3[] = [];
        for (let i = 0; i < 28; i++) {
            const a = (i / 28) * Math.PI * 2;
            out.push([Math.cos(a) * 1.4, Math.sin(a) * 1.4, Math.sin(a * 3) * 0.12]);
        }
        return out;
    },
    // Thin slabs standing in a fan, one for each certificate.
    certs: () => Array.from({ length: 11 }, (_, i): V3 => [(i - 5) * 0.26, 0, -Math.abs(i - 5) * 0.12]),
    // A gate: two pillars and a lintel.
    door: () => {
        const out: V3[] = [];
        for (let y = 0; y < 7; y++) for (const x of [-0.9, 0.9]) out.push([x, y * 0.34 - 1.2, 0]);
        for (let x = -3; x <= 3; x++) out.push([x * 0.3, 7 * 0.34 - 1.2, 0]);
        return out;
    },
    // A dome of blocks, an igloo of our own.
    globe: () => {
        const out: V3[] = [];
        for (let ring = 0; ring < 6; ring++) {
            const lat = (ring / 6) * (Math.PI / 2);
            const n = Math.max(4, Math.round(16 * Math.cos(lat)));
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2 + ring * 0.3;
                out.push([Math.cos(a) * Math.cos(lat) * 1.4, Math.sin(lat) * 1.4 - 0.8, Math.sin(a) * Math.cos(lat) * 1.4]);
            }
        }
        return out;
    },
};

/** A station: its blocks (one instanced mesh), where each stands in the form and where it floats while scattered. */
function stationOf(el: HTMLElement, phone: boolean) {
    const form = (FORMS[el.dataset.world!] ?? FORMS.globe!)();
    const slab = el.dataset.world === "certs";
    const geo = slab ? new THREE.BoxGeometry(0.06, 1.3, 0.9) : new THREE.BoxGeometry(0.3, 0.3, 0.3);
    const mat = phone
        ? new THREE.MeshStandardMaterial({ color: 0x1f5c3d, roughness: 0.2, metalness: 0.5, emissive: 0x0b2a1a, emissiveIntensity: 1 })
        : new THREE.MeshPhysicalMaterial({ color: 0x1c4a33, roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.9, emissive: 0x0a2416, emissiveIntensity: 1 });
    const blocks = new THREE.InstancedMesh(geo, mat, form.length);
    // A few blocks lit from inside, glowing through the bloom.
    const lit = new THREE.Color(0x6dffb0);
    const dark = new THREE.Color(0xffffff);
    form.forEach((_, i) => blocks.setColorAt(i, (i * 37) % 9 === 0 ? lit.clone().multiplyScalar(3) : dark));
    const group = new THREE.Group();
    group.add(blocks);
    const scatter = form.map((): V3 => {
        const a = Math.random() * Math.PI * 2, r = 2.5 + Math.random() * 3;
        return [Math.cos(a) * r, (Math.random() - 0.5) * 4, Math.sin(a) * r - 1];
    });
    const spin = form.map(() => [Math.random() * 6, Math.random() * 6, (Math.random() - 0.5) * 2] as V3);
    const delay = form.map(() => Math.random() * 0.35);
    return { group, blocks, form, scatter, spin, delay };
}

/** The land under the path: a wide sheet of lines rising and falling, fading into the fog. */
function land(length: number) {
    const geo = new THREE.PlaneGeometry(70, length + 60, 28, Math.round((length + 60) / 2.5));
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        // Flat along the path, rising into ridges either side of it.
        const ridge = Math.min(1, Math.abs(x) / 14) ** 2;
        p.setZ(i, (Math.sin(x * 0.35 + y * 0.12) * 0.6 + Math.sin(y * 0.31 - x * 0.18) * 0.5 + Math.sin(x * 0.9 + y * 0.7) * 0.15) * (0.3 + ridge * 3.2));
    }
    const lines = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: 0x1f6b42, transparent: true, opacity: 0.22, depthWrite: false }));
    geo.dispose();
    lines.rotation.x = -Math.PI / 2;
    lines.position.set(0, -2.6, -length / 2 + 10);
    return lines;
}

export default function World() {
    const ref = useRef<HTMLDivElement>(null);
    const hud = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const host = ref.current;
        const overlay = hud.current;
        if (!host || !overlay) return;
        let renderer: THREE.WebGLRenderer;
        try {
            renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
        } catch {
            return;
        }
        const phone = window.matchMedia("(max-width: 767px)").matches;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)");
        renderer.setClearColor(GROUND, 1);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1 : 1.5));
        host.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        // Drawn as the scene's own background, not only the clear colour: the post passes would lift a bare clear.
        scene.background = new THREE.Color(GROUND);
        scene.fog = new THREE.Fog(GROUND, 5, 24);
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        scene.environment = pmrem.fromScene(room, 0.04).texture;
        room.dispose();
        pmrem.dispose();
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);

        // The stations, one per block, along the path, each with its callouts.
        const blocks = [...document.querySelectorAll<HTMLElement>("[data-world]")];
        const stations = blocks.map((el, k) => {
            const s = stationOf(el, phone);
            scene.add(s.group);
            const call = document.createElement("div");
            call.className = "w-call";
            call.innerHTML = `<span class="w-call-line"></span><p class="w-call-text label"></p>`;
            call.querySelector("p")!.innerText = `${el.dataset.label ?? ""}\n${el.dataset.name ?? ""}`;
            const read = document.createElement("div");
            read.className = "w-read";
            read.innerHTML = `<span class="w-call-line"></span><p class="w-call-text label"></p>`;
            read.querySelector("p")!.innerText = el.dataset.meta ?? "";
            overlay.append(call, read);
            return { el, ...s, k, x: 0, baseY: 0, turn: k * 1.7, centre: 0, call, read };
        });
        const length = blocks.length * GAP;
        scene.add(land(length));

        // Dust in the air along the whole path.
        const count = phone ? 1400 : 4000;
        const dust = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) dust.set([(Math.random() - 0.5) * 26, (Math.random() - 0.5) * 14 + 1, NEAR + 4 - Math.random() * (length + 20)], i * 3);
        const dustGeo = new THREE.BufferGeometry();
        dustGeo.setAttribute("position", new THREE.BufferAttribute(dust, 3));
        const dustBase = dust.slice();
        scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0x9ff0c4, size: phone ? 0.045 : 0.03, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending })));

        // A light that sweeps round the station in front, so the ice catches glints as it turns.
        const glint = new THREE.PointLight(0x9dffc8, 4, 7, 2);
        scene.add(glint, new THREE.AmbientLight(0x406050, 0.6));

        // The glow and the split, on a laptop.
        let composer: EffectComposer | null = null;
        let split: ShaderPass | null = null;
        if (!phone) {
            composer = new EffectComposer(renderer);
            composer.addPass(new RenderPass(scene, camera));
            composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.4, 0.45));
            split = new ShaderPass(SplitShader);
            composer.addPass(split);
            composer.addPass(new OutputPass());
        }

        let w = 0, h = 0, wide = false;
        const measure = () => {
            w = window.innerWidth;
            h = window.innerHeight;
            wide = w >= 900;
            renderer.setSize(w, h, false);
            composer?.setSize(w, h);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            // How far to the side an object stands: beside the words on a wide screen, centred above them on a phone.
            const half = Math.tan((camera.fov * Math.PI) / 360) * NEAR * camera.aspect;
            stations.forEach((s) => {
                const side = s.el.dataset.side === "left" ? -1 : s.el.dataset.side === "right" ? 1 : 0;
                s.x = wide ? side * half * 0.5 : 0;
                s.baseY = wide ? 0 : 1.3;
                // Smaller on a phone, where it stands above the words.
                s.group.scale.setScalar(wide ? 1 : 0.62);
                s.group.position.set(s.x, s.baseY, -s.k * GAP);
                const r = s.el.getBoundingClientRect();
                s.centre = r.top + window.scrollY + r.height / 2;
            });
        };
        measure();
        const resize = new ResizeObserver(measure);
        // Anything above a block changing height moves it: the page's own height is watched too.
        blocks.forEach((b) => resize.observe(b));
        resize.observe(document.documentElement);
        window.addEventListener("resize", measure);

        /** Where along the path the camera is: k when block k's middle is at the middle of the screen. */
        const along = () => {
            const v = window.scrollY + h / 2;
            const c = stations.map((s) => s.centre);
            if (!c.length) return 0;
            if (v <= c[0]!) return (v - c[0]!) / h;
            for (let k = 0; k < c.length - 1; k++) if (v < c[k + 1]!) return k + (v - c[k]!) / (c[k + 1]! - c[k]!);
            return c.length - 1 + Math.min(0.6, (v - c[c.length - 1]!) / h);
        };

        const corner = overlay.querySelector<HTMLElement>("[data-corner]")!;
        const counter = overlay.querySelector<HTMLElement>("[data-count]")!;
        let px = 0, py = 0, f = along(), camX = 0, camY = 0, shownCorner = -1;
        const onMove = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            px = e.clientX / w - 0.5;
            py = e.clientY / h - 0.5;
        };
        window.addEventListener("pointermove", onMove, { passive: true });

        const v = new THREE.Vector3();
        const tmp = new THREE.Object3D();
        /** Where a point of the world falls on the screen, in CSS pixels. */
        const onScreen = (x: number, y: number, z: number) => {
            v.set(x, y, z).project(camera);
            return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h, v.z] as const;
        };

        let frame = 0, last = 0, time = 0;
        const loop = (now: number) => {
            frame = requestAnimationFrame(loop);
            const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
            last = now;
            const moving = !still.matches;
            if (moving) time += dt;
            const want = along();
            // Nothing to draw while the hero still fills the screen.
            overlay.toggleAttribute("data-on", want > -0.6);
            if (want < -1.2) return;
            f += (want - f) * (moving ? 1 - Math.exp(-dt * 6) : 1);
            const sv = scrollSpeed();
            const k = 1 - Math.exp(-dt * 3);
            camX += (px * 0.8 - camX) * k;
            camY += (-py * 0.5 - camY) * k;
            camera.position.set(camX, camY + Math.sin(f * 1.3) * 0.25, -f * GAP + NEAR);
            camera.lookAt(camX * 0.4, 0, -f * GAP - 4);
            // Banking a little with the scroll, as a camera on a rig would.
            camera.rotateZ(sv * 0.06);
            camera.updateMatrixWorld();
            stations.forEach((s) => {
                // Only the ones near the camera are worth turning.
                const d = Math.abs(s.k - f);
                s.group.visible = d < 2.2;
                // Its callouts: drawn to it while it is the one in front, fading as the camera moves on.
                const near = Math.max(0, 1 - d * 2.2);
                s.call.style.opacity = s.read.style.opacity = near.toFixed(3);
                if (near > 0) {
                    const p = s.group.position;
                    const [ax, ay] = onScreen(p.x - 1.1, p.y + 1.25, p.z);
                    const [bx, by] = onScreen(p.x + 1.15, p.y - 1.1, p.z);
                    s.call.style.translate = `${ax.toFixed(1)}px ${ay.toFixed(1)}px`;
                    s.read.style.translate = `${bx.toFixed(1)}px ${by.toFixed(1)}px`;
                }
                if (!s.group.visible) return;
                // The blocks fly together into the form as the camera arrives, each a little after the last, tumbling
                // until they land; moving on, they come apart again. A fast scroll shakes them loose.
                const come = Math.max(0, 1 - d * 0.9);
                s.group.position.y = s.baseY + Math.sin(time * 0.8 + s.k) * 0.1;
                const loose = Math.min(1, Math.abs(sv) * 0.6);
                for (let i = 0; i < s.form.length; i++) {
                    const t = Math.max(0, Math.min(1, (come - s.delay[i]!) / (1 - 0.35)));
                    const e = 1 - (1 - t) ** 3;
                    const a = s.form[i]!, b = s.scatter[i]!, r = s.spin[i]!;
                    const drift = Math.sin(time * 0.6 + i) * 0.15 * (1 - e) + loose * Math.sin(time * 3 + i) * 0.12;
                    tmp.position.set(b[0] + (a[0] - b[0]) * e, b[1] + (a[1] - b[1]) * e + drift, b[2] + (a[2] - b[2]) * e);
                    tmp.rotation.set((1 - e) * (r[0] + time * 0.3 * r[2]), (1 - e) * (r[1] + time * 0.4 * r[2]), 0);
                    tmp.scale.setScalar(0.6 + 0.4 * e);
                    tmp.updateMatrix();
                    s.blocks.setMatrixAt(i, tmp.matrix);
                }
                s.blocks.instanceMatrix.needsUpdate = true;
                s.turn += moving ? dt * (0.12 + sv * 2) : 0;
                s.group.rotation.set(0.15 + py * 0.25 + sv * 0.2, s.turn + px * 0.5, 0);
            });
            // The corners: where along the path the reader is.
            const at = Math.max(0, Math.min(stations.length - 1, Math.round(f)));
            if (at !== shownCorner) {
                shownCorner = at;
                corner.innerText = `${stations[at]?.el.dataset.label ?? ""}\nScroll to discover`;
                counter.innerText = `${String(at + 1).padStart(2, "0")} / ${String(stations.length).padStart(2, "0")}`;
            }
            // The dust drifts: each mote on its own slow loop.
            if (moving) {
                for (let i = 0; i < count; i++) {
                    const j = i * 3;
                    dust[j] = dustBase[j]! + Math.sin(time * 0.3 + i) * 0.35;
                    dust[j + 1] = dustBase[j + 1]! + Math.sin(time * 0.22 + i * 1.7) * 0.45;
                }
                dustGeo.attributes.position!.needsUpdate = true;
            }
            const front = stations[Math.max(0, Math.min(stations.length - 1, Math.round(f)))];
            if (front) glint.position.set(front.group.position.x + Math.cos(time * 0.9) * 3.4, front.group.position.y + 1.6 + Math.sin(time * 0.6) * 0.6, front.group.position.z + Math.sin(time * 0.9) * 3.4);
            if (split) {
                // Splitting while the page moves fast, and briefly between two stations.
                const between = Math.sin(Math.PI * (f - Math.floor(f))) ** 8;
                split.uniforms.uAmount.value = moving ? Math.min(1, Math.abs(sv) * 1.6 + between * 0.25) : 0;
                split.uniforms.uTime.value = time;
            }
            if (composer) composer.render();
            else renderer.render(scene, camera);
        };
        frame = requestAnimationFrame(loop);

        return () => {
            cancelAnimationFrame(frame);
            resize.disconnect();
            window.removeEventListener("resize", measure);
            window.removeEventListener("pointermove", onMove);
            stations.forEach((s) => {
                s.call.remove();
                s.read.remove();
            });
            scene.traverse((o) => {
                const m = o as THREE.Mesh;
                m.geometry?.dispose();
                const mat = m.material as THREE.MeshBasicMaterial | undefined;
                mat?.map?.dispose();
                mat?.dispose();
            });
            scene.environment?.dispose();
            composer?.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            renderer.domElement.remove();
        };
    }, []);

    return (
        <>
            <div ref={ref} aria-hidden="true" className="world" />
            {/* The callouts drawn to the station in front, and the corners' readouts (World above). */}
            <div ref={hud} aria-hidden="true" className="w-hud">
                <p data-corner className="w-corner w-corner-left label" />
                <p data-count className="w-corner w-corner-right label tabular-nums" />
            </div>
        </>
    );
}
