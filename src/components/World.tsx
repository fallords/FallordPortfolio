"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { FXAAPass } from "three/examples/jsm/postprocessing/FXAAPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { setWorldReady } from "@/lib/portraitProgress";
import { decode } from "./motion/textfx";
import { castle, moor } from "./world/stations/hero";
import { SKY_HIGH, SKY_LOW } from "./world/stations/hero-extra";
import { relic } from "./world/stations/works";
import { stair } from "./world/stations/experience";
import { stack } from "./world/stations/about";
import { seals } from "./world/stations/certs";
import { tome } from "./world/stations/writing";
import { ARRIVE, MARK_CENTRE, PORTALS, STAGE, THROUGH, emblem, motes } from "./world/stations/contact";
import { CutPass, PrintPass, nightGrade, voidBackground } from "./world/post";
import { drift } from "./world/drift";
import { CHOREO, GAP, NEAR, FLOOR, MIST, VOID, hash, smooth, noiseTexture, softTexture, Mats, BOX, Built, clamp01 } from "./world/kit";
import "./world.css";

/*
 * The whole home page as one misty medieval moor at dusk, on one canvas fixed to the screen, made the way igloo.inc
 * makes its snowfield: rough ground fading into fog, soft sky light and real shadows, and every object built of many
 * small hewn blocks with a rough surface (procedural noise for the bumps), which rise into place when the camera
 * first arrives. Every block of the page marked `data-world` is a station along a path (its form: stationOf).
 *
 * Between two stations it changes scene the way igloo does (world/post.ts): both stations are rendered and a jagged
 * diagonal ice cut climbs the screen with the scroll, the old view sliding up and away while the camera pulls back,
 * the new one rising from below, both smeared in a spectral blur near the cut, the edge torn like a losing signal.
 * The keep has a sky dome and the moor; the floating stations after it hang in igloo's void (drifting mist, twinkling
 * dots, blurred names). No grade or filter over it: the picture as drawn. The end is reached through three gates the
 * camera flies through, slowly, with the scroll; the path is a loop, round from the end to the keep. On a phone, where two renders a frame cost too much, the camera glides between stations
 * through thickening mist instead. The wheel moves the path as igloo's scroll does: at once, eased by two followers, settling after a pause. Snow drifts down, low
 * fog banks drift across. The corners say where along the path the reader is.
 */

/** What stands at a station, by the block's `data-world`. */
/** Phones and tablets (narrow, or touch first): no cut pass, no refraction, fewer particles, lower resolution. */
const LIGHT = "(max-width: 1023px), (pointer: coarse)";

function stationOf(el: HTMLElement, mats: Mats, phone: boolean): Built {
    const kind = el.dataset.world;
    const n = Number(el.dataset.count) || 4;
    const seed = Number(el.dataset.seed) || 1;
    if (kind === "castle") return castle(mats, phone);
    if (kind === "relic") return relic(mats, seed, phone);
    if (kind === "stair") return stair(mats, n, el, phone);
    if (kind === "stack") return stack(mats, phone);
    if (kind === "seals") return seals(mats, n, el, phone);
    if (kind === "tome") return tome(mats, seed, el, phone);
    if (kind === "motes") return motes(mats, phone);
    return emblem(mats);
}

/** The sky: a dome shaded by a diagonal gradient across the screen, light at the upper right. */
function skyDome() {
    const mat = new THREE.ShaderMaterial({
        // The same colours the ground and mountains fog toward (hero-extra), so the horizon has no seam.
        uniforms: { uLight: { value: SKY_HIGH }, uDark: { value: SKY_LOW }, uRes: { value: new THREE.Vector2(1, 1) } },
        vertexShader: /* glsl */ `
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec2 uRes;
void main() {
    vec2 s = gl_FragCoord.xy / uRes;
    float g = (s.x + s.y) * 0.5;
    g *= g;
    gl_FragColor = vec4(mix(uDark, uLight, g), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(80, 24, 16), mat);
    dome.renderOrder = -1;
    dome.frustumCulled = false;
    return dome;
}

/* ------------------------------------------------------------------ sound */

type Sound = { ctx: AudioContext; master: GainNode; whoosh: () => void };

/**
 * The moor's sound, made from noise, nothing downloaded: wind (noise through a band-pass whose pitch and loudness
 * drift slowly) and a gust that rises and falls each time the view changes station.
 */
function makeSound(): Sound {
    const ctx = new AudioContext();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 420;
    band.Q.value = 0.9;
    const wind = ctx.createGain();
    wind.gain.value = 0.22;
    const pitch = ctx.createOscillator();
    pitch.frequency.value = 0.07;
    const pitchDepth = ctx.createGain();
    pitchDepth.gain.value = 240;
    pitch.connect(pitchDepth).connect(band.frequency);
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.11;
    const swellDepth = ctx.createGain();
    swellDepth.gain.value = 0.12;
    swell.connect(swellDepth).connect(wind.gain);
    src.connect(band).connect(wind).connect(master);
    src.start();
    pitch.start();
    swell.start();

    const whoosh = () => {
        const t = ctx.currentTime;
        const g = ctx.createBufferSource();
        g.buffer = buf;
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.setValueAtTime(260, t);
        f.frequency.exponentialRampToValueAtTime(2000, t + 0.35);
        f.frequency.exponentialRampToValueAtTime(240, t + 1.2);
        const amp = ctx.createGain();
        amp.gain.setValueAtTime(0.0001, t);
        amp.gain.exponentialRampToValueAtTime(0.3, t + 0.3);
        amp.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
        g.connect(f).connect(amp).connect(master);
        g.start(t, Math.random());
        g.stop(t + 1.3);
    };
    return { ctx, master, whoosh };
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV"];

/** Inside something that scrolls or takes input of its own, where the stage leaves the wheel and the pointer alone. */
const OWN = "dialog, [role='dialog'], input, textarea, select, a, button, label";

export default function World() {
    const ref = useRef<HTMLDivElement>(null);
    const hud = useRef<HTMLDivElement>(null);
    /** One piece on (1) or back (-1) along the path: the arrows in a phone's bar. Set once the world runs. */
    const step = useRef<(d: 1 | -1) => void>(() => {});
    const sound = useRef<Sound | null>(null);
    const [soundOn, setSoundOn] = useState(false);
    const [dead, setDead] = useState(false);
    const soundOnRef = useRef(false);

    const toggleSound = () => {
        const on = !soundOnRef.current;
        soundOnRef.current = on;
        setSoundOn(on);
        // Made on the first press: a browser only lets sound start from something the visitor did.
        sound.current ??= makeSound();
        const { ctx, master } = sound.current;
        if (on) void ctx.resume();
        master.gain.setTargetAtTime(on ? 0.6 : 0, ctx.currentTime, on ? 0.6 : 0.25);
    };

    // The sound goes with the page.
    useEffect(
        () => () => {
            void sound.current?.ctx.close();
            sound.current = null;
        },
        [],
    );

    useEffect(() => {
        const host = ref.current;
        const overlay = hud.current;
        if (!host || !overlay) return;
        // Phones and tablets get the lighter world (see LIGHT).
        const phone = window.matchMedia(LIGHT).matches;
        // Smoothed edges only where the scene is drawn straight to the screen: behind the post passes they cost and do nothing.
        // Throws where there is no WebGL; the boundary round the world then shows the plain page (WorldFailed).
        const renderer = new THREE.WebGLRenderer({ antialias: phone, powerPreference: "high-performance" });
        // The card taken away (the driver restarted, the laptop slept): three.js draws on if it is given back. If not, the plain page.
        let lost: ReturnType<typeof setTimeout>;
        const onLost = () => (lost = setTimeout(() => setDead(true), 4000));
        const onRestored = () => clearTimeout(lost);
        renderer.domElement.addEventListener("webglcontextlost", onLost);
        renderer.domElement.addEventListener("webglcontextrestored", onRestored);
        // The mist's own colour behind everything: what the crystal relics' transmission sees through the ice where
        // nothing opaque stands behind them, so they read pale, not dark.
        renderer.setClearColor(MIST);
        const root = document.documentElement;
        // From here the page no longer scrolls: it is a stage, and the wheel, a swipe or the keys move along the path.
        root.setAttribute("data-stage", "");
        window.scrollTo(0, 0);
        const still = window.matchMedia("(prefers-reduced-motion: reduce)");
        // A phone's screen is dense: drawn at 1:1 it looks soft. 1.5 is sharp, and the quality step brings it down if slow.
        // Graphics built into the processor stop at 1.25 (a laptop scaled to 125% at its own pixels) and have coarser shadows.
        const gl = renderer.getContext();
        const card = gl.getExtension("WEBGL_debug_renderer_info");
        const weak = !phone && !!card && /intel|radeon(\(tm\)| \(tm\))? (\w+ )?graphics/i.test(String(gl.getParameter(card.UNMASKED_RENDERER_WEBGL)));
        // Built-in graphics start at 1: any sharper they never held it, and the first half minute stuttered.
        let dpr = Math.min(window.devicePixelRatio, weak ? 1 : 1.5);
        // What is seen through the ice is drawn apart, and blurred by it: at half size it looks the same.
        renderer.transmissionResolutionScale = 0.5;
        // Asking the card how each shader fared holds the frame up until it answers: only worth it while developing.
        renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
        renderer.setPixelRatio(dpr);
        renderer.toneMapping = nightGrade();
        // Held down: the mist stays pale, the pieces in it read darker and more solid against it.
        renderer.toneMappingExposure = 0.84;
        renderer.shadowMap.enabled = !phone;
        renderer.shadowMap.type = THREE.PCFShadowMap;
        host.appendChild(renderer.domElement);

        // Fine enough to read up close on the ground and the stone at full resolution.
        const stoneBump = noiseTexture(phone ? 256 : 512, 8, 5, 1);
        const clothBump = noiseTexture(128, 32, 2, 7);
        const windMap = noiseTexture(128, 4, 3, 11);
        const mats: Mats = {
            stone: new THREE.MeshStandardMaterial({ color: 0xa4a7ac, roughness: 0.92, bumpMap: stoneBump, bumpScale: 3 }),
            dark: new THREE.MeshStandardMaterial({ color: 0x7d8186, roughness: 1, bumpMap: stoneBump, bumpScale: 3 }),
            wood: new THREE.MeshStandardMaterial({ color: 0x3d2f24, roughness: 0.9, bumpMap: clothBump, bumpScale: 2 }),
            soft: softTexture(),
            cloth: clothBump,
        };

        const scene = new THREE.Scene();
        // Drawn as the scene's own background, not only the clear colour: the post passes would lift a bare clear.
        scene.background = new THREE.Color(MIST);
        const fog = new THREE.FogExp2(MIST, 0.04);
        scene.fog = fog;
        const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);
        // The light, as a winter night with a moon: a cool sky over a darker ground (hemisphere), a low light a touch warm on the
        // lit faces with long soft shadows, a cold rim from behind that picks out every edge against the mist, and a
        // faint studio reflection on every surface (environment) so stone, ice and wood have some sheen in the shade.
        scene.add(new THREE.HemisphereLight(0xd6e0ee, 0x2f3540, 0.36));
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environmentIntensity = 0.1;
        pmrem.dispose();
        const rim = new THREE.DirectionalLight(0xc4d4ff, 0.9);
        scene.add(rim, rim.target);
        const sun = new THREE.DirectionalLight(0xfff0de, 1.75) /* set for each station by sunAt */;
        sun.castShadow = !phone;
        sun.shadow.mapSize.setScalar(weak ? 1024 : 2048);
        sun.shadow.camera.left = sun.shadow.camera.bottom = -5;
        sun.shadow.camera.right = sun.shadow.camera.top = 5;
        sun.shadow.camera.near = 1;
        sun.shadow.camera.far = 30;
        sun.shadow.bias = -0.0005;
        sun.shadow.normalBias = 0.02;
        sun.shadow.radius = 6;
        scene.add(sun, sun.target);


        const blocks = [...document.querySelectorAll<HTMLElement>("[data-world]")];
        const N = blocks.length;
        const stations = blocks.map((el, k) => {
            const st = stationOf(el, mats, phone);
            scene.add(st.group);
            return { el, ...st, k, each: el.querySelectorAll("[data-piece]"), front: 0, x: 0, base: 1, since: -1, hover: 0, home: new THREE.Vector3() };
        });
        // The stations' own lamps are never drawn with: a few lamps that are always in the scene stand in for those in
        // view. Were the number of lamps to change from view to view, every material would be compiled anew each time,
        // and the picture would stop for seconds.
        const lamps: THREE.PointLight[] = [];
        stations.forEach((st) =>
            st.group.traverse((o) => {
                if (!(o instanceof THREE.PointLight)) return;
                o.layers.set(31);
                lamps.push(o);
            }),
        );
        const pool = Array.from({ length: phone ? 3 : 4 }, () => new THREE.PointLight(0xffffff, 0, 1, 2));
        scene.add(...pool);
        const lampAt = new THREE.Vector3();
        /** The lamps for the view about to be drawn: those of the stations now visible, the nearest first. */
        const lightUp = (cam: THREE.Camera) => {
            const on = lamps.filter((l) => {
                let o: THREE.Object3D | null = l;
                while (o?.visible) o = o.parent;
                return !o && l.intensity > 0;
            });
            on.forEach((l) => {
                l.updateWorldMatrix(true, false);
                l.userData.far = lampAt.setFromMatrixPosition(l.matrixWorld).distanceToSquared(cam.position);
            });
            on.sort((a, b) => a.userData.far - b.userData.far);
            pool.forEach((p, i) => {
                const l = on[i];
                // Dimmed with distance, so one that gives its place up to a nearer one is already dark.
                p.intensity = l ? l.intensity * clamp01((18 - Math.sqrt(l.userData.far)) / 5) : 0;
                if (!l) return;
                p.color.copy(l.color);
                p.distance = l.distance;
                p.position.setFromMatrixPosition(l.matrixWorld);
            });
        };
        const length = N * GAP;
        const land = moor(phone, windMap, mats);
        // The moor, its fog and its snow: drawn only over the keep. The stations after it float far above them.
        const ground = new THREE.Group();
        ground.add(land);
        scene.add(ground);
        const sky = skyDome();
        scene.add(sky);
        // Past the keep the sky and the moor give way to igloo's void: drifting mist and twinkling dots.
        const voidBg = voidBackground();
        voidBg.group.visible = false;
        scene.add(voidBg.group);
        /** The keep's sky and ground, or the void, for whichever station is being drawn. */
        const setVoid = (on: boolean) => {
            voidBg.group.visible = on;
            sky.visible = !on;
            ground.visible = !on;
        };
        // The camera of the station being left (camera) and of the one arriving (camB), for the cut between them.
        const camB = new THREE.PerspectiveCamera(40, 1, 0.1, 90);

        // Low banks of fog drifting across the path.
        const banks: { s: THREE.Sprite; v: number; x0: number }[] = [];
        for (let i = 0; i < (phone ? 12 : 60); i++) {
            const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: mats.soft, color: 0xb4bbcc, transparent: true, opacity: 0.08 + hash(i, 1) * 0.08, depthWrite: false }));
            const x0 = (hash(i, 2) - 0.5) * 30;
            b.position.set(x0, FLOOR + 0.3 + hash(i, 3) * 1.4, NEAR - hash(i, 4) * (length + 10));
            if (b.position.z < -40) continue; // behind the hills
            b.scale.set(8 + hash(i, 5) * 8, 2.5 + hash(i, 6) * 2, 1);
            ground.add(b);
            banks.push({ s: b, v: 0.15 + hash(i, 7) * 0.25, x0 });
        }

        // From the last project on to the last piece of writing the camera flies, one curve from each station to the next,
        // instead of cutting (see flyOver): through thin mist, and from the archive on to the writing and from one piece
        // to the next through loose leaves of parchment, so each move is felt as travel.
        type Glide = { k: number; way: ReturnType<typeof drift>; placed: boolean; over: boolean };
        const glides: Glide[] = [];
        blocks.forEach((b, i) => {
            const pair = `${b.dataset.world}>${blocks[i + 1]?.dataset.world}`;
            const pages = pair === "seals>tome" || pair === "tome>tome";
            if (!pages && pair !== "relic>stair" && pair !== "stair>stack" && pair !== "stack>seals") return;
            const way = drift(mats, phone, pages);
            scene.add(way.group);
            glides.push({ k: i, way, placed: false, over: pair === "stair>stack" });
        });
        const glideOf = (k: number) => glides.find((g) => g.k === k);

        /** Points the sun at a station, so its shadows fall there; or `t` of the way on to station `k2`. */
        const sunP = new THREE.Vector3();
        const sunQ = new THREE.Vector3();
        const SUN = new THREE.Color(0xfff0de);
        const SNOW_SUN = new THREE.Color(0xdfe4f6);
        const sunAt = (k: number, k2 = k, t = 0) => {
            const st = stations[Math.max(0, Math.min(N - 1, k))];
            const st2 = stations[Math.max(0, Math.min(N - 1, k2))];
            if (!st || !st2) return;
            // The end's floor lies deep below its station's origin (STAGE): the light goes down there with it.
            const p = sunP.copy(st.group.position);
            if (st.el.dataset.world === "motes") p.add(STAGE);
            if (t > 0) p.lerp(sunQ.copy(st2.group.position), t);
            sun.target.position.set(p.x, p.y + FLOOR, p.z);
            // Low and from the side: it rakes across the faces, so every chisel mark and joint casts a shadow.
            sun.position.set(p.x - 9, p.y + 4.5, p.z + 2.5);
            sun.target.updateMatrixWorld();
            rim.target.position.copy(sun.target.position);
            rim.position.set(p.x + 6, p.y + 5, p.z - 8);
            rim.target.updateMatrixWorld();
            // Over the keep's snow the sun is held down and cooled, so the snow lies grey-blue, as igloo's, not white.
            const snow = (k <= 0 ? 1 - t : 0) + (k2 <= 0 ? t : 0);
            sun.intensity = 1.75 - 0.83 * snow;
            sun.color.copy(SUN).lerp(SNOW_SUN, snow);
        };
        let sunFor = -1; // how far the sun has gone from `from` to `next` during a flight with one camera, -1 when the cut decides
        let from = 0;
        let next = 1; // the station the change from `from` goes to: after the end, the keep again
        let composer: EffectComposer | null = null;
        let cut: CutPass | null = null;
        let print: PrintPass | null = null;
        if (!phone) {
            composer = new EffectComposer(renderer);
            // The buffer the scene itself is drawn into (the cut's, always this one): its edges smoothed. Not on graphics
            // built into the processor: there it took a third of the frame, better spent on a sharper picture.
            composer.renderTarget1.samples = weak ? 0 : 4;
            // The other only ever holds the finished picture, on its way to the last pass.
            composer.renderTarget2.texture.type = THREE.UnsignedByteType;
            cut = new CutPass(scene, camera, camB, stoneBump, (which) => {
                // During a change each view shows only its own station, so the next one never hangs behind the first.
                if (cut && cut.progress > 0 && cut.progress < 1 && next !== from) {
                    stations[from]!.group.visible = !which;
                    stations[next]!.group.visible = !!which;
                }
                if (sunFor >= 0) sunAt(from, next, sunFor);
                else sunAt(which ? next : from);
                setVoid((which ? next : from) > 0);
                sky.position.copy(which ? camB.position : camera.position);
                sky.updateMatrixWorld();
                lightUp(which ? camB : camera);
            });
            composer.addPass(cut);
            const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.7, 0.92);
            // Worked out at half its usual size: a glow this soft looks the same.
            const size = bloom.setSize.bind(bloom);
            bloom.setSize = (bw, bh) => size(bw / 2, bh / 2);
            composer.addPass(bloom);
            // Half the memory to move for every point, which is what built-in graphics are short of.
            if (weak)
                for (const rt of [composer.renderTarget1, cut.rtA, cut.rtB, bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) {
                    rt.texture.format = THREE.RGBFormat;
                    rt.texture.type = THREE.UnsignedInt101111Type;
                }
            print = new PrintPass();
            composer.addPass(print);
            // Last, on the finished picture: smooths what the buffer above cannot, bright edges and the cut between two views.
            const smooth = new FXAAPass();
            smooth.needsSwap = false; // or the two buffers would trade places every frame
            composer.addPass(smooth);
        }

        // Everything made ready while the reader is still at the top: each station's materials compiled and its pictures
        // sent to the card, a little at a time, so none of it happens the moment the station first comes into view. Run
        // again whenever models or pictures have finished loading; what is ready already costs next to nothing.
        let warming = 0;
        // The station the loop is to draw once out of sight (see rehearse), and what to call when it has.
        let rehearsal: { k: number; done: () => void } | null = null;
        // From when the frame rate is read (adapt): not while things are being loaded and built, which is slow on any card.
        let since = performance.now() + 20000;
        const warm = async () => {
            const run = ++warming;
            since = performance.now() + 20000;
            for (const st of stations) {
                st.group.traverse((o) => o.userData.ready?.(renderer));
                // Compiled for what it will be drawn into: the post passes' buffer, or a phone's screen itself.
                renderer.setRenderTarget(composer ? composer.renderTarget1 : null);
                const ready = renderer.compileAsync(st.group, camera, scene);
                // And what drifts along the flight on from it.
                const way = glideOf(st.k)?.way.group;
                const wayReady = way && renderer.compileAsync(way, camera, scene);
                renderer.setRenderTarget(null);
                await wayReady;
                await ready;
                const maps = new Set<THREE.Texture>();
                st.group.traverse((o) => {
                    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
                    if (m) for (const v of [...Object.values(m), m.userData.back]) if (v instanceof THREE.Texture && v.image) maps.add(v);
                });
                for (const t of maps) {
                    if (run !== warming) return;
                    renderer.initTexture(t);
                    await new Promise((r) => setTimeout(r, 16));
                }
                if (run !== warming) return;
                // Compiled is not yet drawn: the card still finishes each shader and picture the first time it is used.
                await new Promise<void>((done) => (rehearsal = { k: st.k, done }));
                if (run !== warming) return;
            }
            since = performance.now() + 2000;
        };
        THREE.DefaultLoadingManager.onLoad = () => void warm();

        let w = 0;
        let h = 0;
        /**
         * The middle of the flight from the stair (`a`) to the device (`b`), into out[1..4]: round the stair's
         * tower low on its far side, up past its top, high over the gap, then down and round onto the device.
         */
        const overWay = (a: THREE.Vector3, b: THREE.Vector3, out: THREE.Vector3[]) => {
            out[1]!.set(a.x + 5.5, a.y + FLOOR + 2.4, a.z + 3.5);
            out[2]!.set(a.x + 4.5, a.y + FLOOR + 6, a.z - 3);
            out[3]!.set((a.x + b.x) / 2 + 2, a.y + FLOOR + 8.5, (a.z + b.z) / 2 + 1);
            out[4]!.set(b.x + 4, b.y + FLOOR + 7.5, b.z + 3.5);
        };
        /**
         * Every other flight, from one station's camera (out[0]) to the next one's (out[5]), into out[1..4]: a crane move,
         * set out in fixed shares of the way. It draws back and rises, bowing a little to the outer side, crosses at
         * its highest a little past the middle, and comes down onto the next station's own view.
         */
        const CRANE = [
            [0.16, 1.6, 0.5, 1.8],
            [0.4, 3.6, 0.9, 3.4],
            [0.66, 3.4, 0.7, 2.8],
            [0.87, 1.4, 0.25, 1.1],
        ] as const;
        const arcWay = (out: THREE.Vector3[]) => {
            const side = Math.sign(out[5]!.x - out[0]!.x) || 1;
            CRANE.forEach(([t, up, bow, back], n) => {
                out[n + 1]!.lerpVectors(out[0]!, out[5]!, t);
                out[n + 1]!.x -= side * bow;
                out[n + 1]!.y += up;
                out[n + 1]!.z += back;
            });
        };
        const measure = () => {
            w = window.innerWidth;
            h = window.innerHeight;
            const wide = w >= 900;
            renderer.setSize(w, h, false);
            composer?.setSize(w, h);
            camera.aspect = camB.aspect = w / h;
            camera.updateProjectionMatrix();
            camB.updateProjectionMatrix();
            const px = renderer.getDrawingBufferSize(sky.material.uniforms.uRes!.value as THREE.Vector2);
            voidBg.setSize(px.x, px.y);
            voidBg.uniforms.uAspect.value = w / h;
            const half = Math.tan((camera.fov * Math.PI) / 360) * NEAR * camera.aspect;
            stations.forEach((st) => {
                const side = st.el.dataset.side === "left" ? -1 : st.el.dataset.side === "right" ? 1 : 0;
                // What is seen close sits nearer the middle than the other pieces do.
                const kind = st.el.dataset.world;
                st.x = wide ? side * half * (kind === "relic" ? 0.3 : kind === "seals" || kind === "tome" ? 0.17 : kind === "stair" ? 0.27 : kind === "stack" ? 0.33 : 0.45) : 0;
                // On a phone the words sit low: the object stands in the upper part of the screen.
                // (Not the keep: it stands on the moor, and scaled down its snow would float above the ground.)
                st.base = wide || !st.k ? 1 : 0.72;
                // On a phone the floating pieces sit a little higher (above the words); the keep stays on its ground.
                st.group.position.set(st.x, st.k ? VOID + (wide ? 0 : 1.1) : 0, -st.k * GAP);
                st.home.copy(st.group.position);
            });
            // What hangs along each flight is strewn again, from the cameras' new places, the next time it shows.
            glides.forEach((g) => (g.placed = false));
            // Every buffer is made again at the new size: better now, at rest, than in the first frame of the next change.
            if (cut) rehearsal ??= { k: next, done: () => {} };
        };
        measure();
        window.addEventListener("resize", measure);

        /* ---------------------------------------------------------------- moving along: the wheel, a swipe, the keys */

        // Each station holds the first CHOREO of its stretch of the path: scrolling through it plays the station's own
        // choreography (scrub); the rest is the change to the next. The path is a loop, as igloo's is: past the end it
        // comes round to the keep again, and back from the keep it goes to the end. `target` and `f` run on unbounded;
        // the world is drawn at f wrapped into 0..N.
        const wrap = (v: number) => ((v % N) + N) % N;
        /** Station i, the way round the loop nearest to where the path is now. */
        const nearest = (i: number) => i + N * Math.round((target - i) / N);
        /**
         * How fast the path goes where it is now: very slow through the portal into the end (from the last writing
         * station to the motes), so the reader has to scroll on and on, gently, to come down through the rings; half speed while
         * one project's relic drifts up and away and the next rises in its place.
         */
        /** The way from one of a station's pieces to the next, in stations; 0 where there is only one thing to see. */
        const pieceStep = (k: number) => {
            const { world, count } = blocks[k]?.dataset ?? {};
            return (world === "stair" || world === "stack" || world === "seals") && Number(count) > 1 ? CHOREO / (Number(count) - 1) : 0;
        };
        const pace = (touch = false) => {
            const at = ((target % N) + N) % N;
            const k = Math.floor(at);
            // Arrived at the end, the reader does not slide straight on round to the keep.
            if (at - k < CHOREO - 0.02) {
                // Where one piece after another comes to the front, each takes two turns or so of the wheel, or a swipe
                // of half the screen, however many there are: none goes by unseen.
                const step = pieceStep(k);
                if (step) return Math.min(1, touch ? step / (1.3 * 0.55) : step / (WHEEL * 240));
                return k === N - 1 && blocks[k]?.dataset.world === "motes" ? 0.35 : 1;
            }
            if (blocks[N - 1]?.dataset.world === "motes" && k === N - 2) return 0.035;
            if (glideOf(k)) return 0.18;
            return blocks[k]?.dataset.world === "relic" && blocks[k + 1]?.dataset.world === "relic" ? 0.25 : 0.32;
        };
        let target = 0;
        // The path's speed, in stations a second, as igloo scrolls: the wheel adds to it, friction takes it away.
        let sv = 0;
        let lastDir = 1; // the way the reader last moved: a change left part-way leans that way
        let lastInput = 0;
        const indexOfHash = (hash: string) => {
            const el = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null;
            if (!el) return -1;
            const block = el.matches("[data-world]") ? el : el.querySelector<HTMLElement>("[data-world]");
            return block ? blocks.indexOf(block) : -1;
        };
        const start = indexOfHash(location.hash);
        if (start >= 0) target = start;
        let fu = target; // where the path is drawn, following target
        let lead = target; // between the two, as igloo's: it chases target no faster than a set speed, and fu chases it
        // How far one pixel of the wheel moves the path, in stations, where pace() is 1: igloo's 0.00075 of a screen a
        // pixel, with one of its parts about 1.8 screens long.
        const WHEEL = 0.0013;

        const onWheel = (e: WheelEvent) => {
            if (e.ctrlKey || (e.target as Element).closest?.("dialog, [role='dialog']")) return;
            e.preventDefault();
            const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? h : 1;
            const d = Math.max(-120, Math.min(120, e.deltaY * unit));
            // As igloo's wheel: it moves where the path is going, at once and by as much as it turned, with no coast after;
            // and never more than 750 pixels' worth ahead of where the path is drawn, so a hard flick cannot run away
            // (through the portal, where pace() is lowest, that is hardly any way at all).
            const k = WHEEL * pace();
            target = Math.max(fu - 750 * k, Math.min(fu + 750 * k, target + d * k));
            sv = 0;
            if (d) lastDir = Math.sign(d);
            lastInput = performance.now();
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).closest?.("dialog, [role='dialog'], input, textarea, select")) return;
            const step = { ArrowDown: 1, PageDown: 1, " ": 1, ArrowUp: -1, PageUp: -1 }[e.key];
            if (step) target = Math.floor(target + 1e-6) + (step > 0 ? 1 : target - Math.floor(target + 1e-6) > 0.02 ? 0 : -1);
            else if (e.key === "Home") target = nearest(0);
            else if (e.key === "End") target = nearest(N - 1);
            else return;
            e.preventDefault();
            sv = 0;
            lastInput = performance.now() - 1000;
        };
        // The arrows of a phone's bar: like the keys, but stopping at every piece of a station that shows several.
        step.current = (d) => {
            const k0 = Math.floor(target + 1e-6);
            const u = target - k0;
            const own = pieceStep(wrap(k0));
            const to = own ? (Math.round(u / own) + d) * own : -1;
            if (to > -1e-6 && to < CHOREO + 1e-6) target = k0 + to;
            else if (d > 0) target = k0 + 1;
            else target = u > 0.02 ? k0 : k0 - 1 + (pieceStep(wrap(k0 - 1)) ? CHOREO : 0);
            sv = 0;
            lastDir = d;
            lastInput = performance.now() - 1000;
        };
        // Links to a part of the page take the path there instead of jumping.
        const onClick = (e: MouseEvent) => {
            const a = (e.target as Element).closest?.<HTMLAnchorElement>('a[href*="#"]');
            if (!a || a.pathname !== location.pathname || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
            const i = a.hash === "#top" ? 0 : indexOfHash(a.hash);
            if (i < 0) return;
            e.preventDefault();
            e.stopPropagation();
            target = nearest(i);
            sv = 0;
            lastInput = performance.now() - 1000;
            history.replaceState(null, "", a.hash);
        };

        /* ---------------------------------------------------------------- the pointer: a lantern, the trail, turning a piece */

        const ndc = new THREE.Vector2(9, 9);
        const ray = new THREE.Raycaster();
        const sphere = new THREE.Sphere();
        let changing = 0; // how far into the change between two stations, 0 when none
        const pa = new THREE.Vector3();
        const pl = new THREE.Vector3();
        const p0 = new THREE.Vector3();
        const b2 = new THREE.Vector3();
        const ahead = new THREE.Vector3();
        const camPos = new THREE.Vector3();
        const lookAt = new THREE.Vector3();
        // The camera's way into the end (see flyPortal): seven points, set each frame, joined by one smooth curve.
        const flight = new THREE.CatmullRomCurve3(Array.from({ length: 7 }, () => new THREE.Vector3()), false, "centripetal");
        // The camera's way on a flight from one station to the next (see flyOver): six points, set each frame.
        const overGap = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, () => new THREE.Vector3()), false, "centripetal");
        // And where the eyes go meanwhile, on a curve of its own, so the view turns as smoothly as the camera moves.
        const gaze = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, () => new THREE.Vector3()), false, "centripetal");
        const landed = new THREE.Vector3();
        // The flight's camera as last drawn: each frame it eases toward where the curve says, so steps of the wheel
        // never jolt it. Unset (null) when not flying over.
        let glide: { p: THREE.Vector3; q: THREE.Quaternion } | null = null;
        // Stands in at a station's view to find where a flight starts and ends, without moving the real cameras.
        const scout = new THREE.PerspectiveCamera();
        const startP = new THREE.Vector3();
        const startQ = new THREE.Quaternion();
        let rollStep = -1; // how far the projects have rolled from one to the next, -1 when they are not rolling
        let px = 0;
        let py = 0;
        let movedAt = -1e9;
        let drag: { id: number; x: number; y: number; t0: number; tm: number; moved: number; touch: boolean; from: number } | null = null;
        let act = -1;

        /** Whether the ray from the pointer meets the piece at the station in view. */
        const overPiece = () => {
            const st = stations[act];
            if (!st) return false;
            // A finger has no place until it presses: the piece is told of it only now.
            if (phone && st.point) {
                ray.setFromCamera(ndc, camera);
                st.group.updateMatrixWorld();
                st.point(localRay.copy(ray.ray).applyMatrix4(inv.copy(st.group.matrixWorld).invert()));
            }
            const sc = st.base;
            sphere.center.set(st.group.position.x, st.group.position.y + (FLOOR + 1.3) * sc, st.group.position.z);
            sphere.radius = 2.1 * sc;
            ray.setFromCamera(ndc, cut && cut.progress >= 0.5 ? camB : camera);
            return !!st.hovered?.() || (!st.hovered && ray.ray.intersectsSphere(sphere));
        };
        let hovering = false;
        const inv = new THREE.Matrix4();
        const localRay = new THREE.Ray();
        let lastHit: THREE.Vector3 | null = null;

        const onMove = (e: PointerEvent) => {
            ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
            if (e.pointerType === "mouse") {
                px = e.clientX / w - 0.5;
                py = e.clientY / h - 0.5;
                movedAt = performance.now();
            }
            if (!drag || e.pointerId !== drag.id) return;
            const dx = e.clientX - drag.x;
            const dy = e.clientY - drag.y;
            drag.moved += Math.abs(dx) + Math.abs(dy);
            drag.x = e.clientX;
            drag.y = e.clientY;
            if (drag.touch) {
                // A swipe up or down moves along the path, as the wheel does.
                target -= (dy / h) * 1.3 * pace(true);
                // One swipe goes no further than the next piece of a station that shows several (back from the first
                // one, or on from the last, it leaves the station as anywhere else).
                const k0 = Math.floor(drag.from + 1e-6);
                const at = drag.from - k0;
                const own = (dy < 0 ? at < CHOREO - 0.02 : at < CHOREO + 0.02 && at > 0.02) ? pieceStep(wrap(k0)) : 0;
                if (own) target = Math.max(drag.from - own, Math.min(drag.from + own, target));
                if (dy) lastDir = -Math.sign(dy);
                // The finger's speed, kept for the coast after it lifts.
                const dtm = Math.max(8, e.timeStamp - drag.tm) / 1000;
                drag.tm = e.timeStamp;
                sv = Math.max(-2.5, Math.min(2.5, sv * 0.5 + (-(dy / h) * 1.3 * pace(true) / dtm) * 0.5));
                lastInput = performance.now();
                // No coast there either: let go, it settles on the piece at once.
                if (own) {
                    sv = 0;
                    lastInput -= 1300;
                }
            }
        };
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0 || (e.target as Element).closest?.(OWN)) return;
            ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
            const touch = e.pointerType !== "mouse";
            // A mouse press counts only on the piece (a press there opens it); a finger anywhere moves along the path.
            if (!touch && (act === 0 || !overPiece())) return;
            drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: performance.now(), tm: e.timeStamp, moved: 0, touch, from: target };
            if (touch) sv = 0;
        };
        const onUp = (e: PointerEvent) => {
            if (!drag || e.pointerId !== drag.id) return;
            const tap = drag.moved < 8 && performance.now() - drag.t0 < 500;
            drag = null;
            ndc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
            // A press on the piece opens it, as igloo's pieces do; on one certificate of many, that one.
            if (tap && overPiece()) {
                const i = stations[act]!.picked?.() ?? -1;
                const way = i >= 0 ? blocks[act]!.querySelectorAll<HTMLElement>("[data-pick]")[i] : blocks[act]!.querySelector<HTMLElement>("[data-press]");
                way?.click();
            }
            if (phone) stations[act]?.point?.(null);
        };

        // A link from elsewhere (or the back button) to a part of this page.
        const onHash = () => {
            const i = indexOfHash(location.hash);
            if (i >= 0) target = nearest(i);
            sv = 0;
            lastInput = performance.now() - 1000;
        };
        window.addEventListener("hashchange", onHash);
        window.addEventListener("wheel", onWheel, { passive: false });
        window.addEventListener("keydown", onKey);
        document.addEventListener("click", onClick, true);
        window.addEventListener("pointermove", onMove, { passive: true });
        // The pointer leaving the page lets go of whatever it was over.
        const onLeave = () => (movedAt = -1e9);
        document.documentElement.addEventListener("mouseleave", onLeave);
        window.addEventListener("pointerdown", onDown);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);

        const tmp = new THREE.Vector3();
        const nodePts: THREE.Vector3[] = [];
        const nodeSvg = overlay.querySelector<SVGSVGElement>("[data-nodes]");
        const nodeLine = overlay.querySelector<SVGPolylineElement>("[data-nodes] polyline")!;
        const nodeTexts = [...overlay.querySelectorAll<SVGTextElement>("[data-nodes] text")];
        // Callouts for the stations that carry a code (data-code): built here, laid over the world.
        type Part = { el: HTMLElement; line: HTMLElement; anchor: [number, number]; off: [number, number] };
        const callouts = stations
            .filter((st) => st.el.dataset.code)
            .map((st) => {
                const root = document.createElement("div");
                root.className = "w-callout";
                root.setAttribute("aria-hidden", "true");
                const part = (cls: string, text: string, anchor: [number, number], off: [number, number]): Part => {
                    const line = document.createElement("span");
                    line.className = "w-callout-line";
                    const el = document.createElement("p");
                    el.className = `w-callout-text label ${cls}`;
                    el.innerText = text;
                    root.append(line, el);
                    return { el, line, anchor, off };
                };
                const parts = [
                    part("w-callout-name", `${st.el.dataset.code}\n${st.el.dataset.label ?? ""}`, [-0.55, 2.7], [-150, -70]),
                    part("w-callout-meta", st.el.dataset.meta ?? "", [0.6, 1.5], [120, 10]),
                    part("w-callout-go", "Click to explore", [0.45, 0.4], [100, 70]),
                ];
                // The way in opens the station's panel.
                const go = parts[2]!.el;
                go.addEventListener("click", () => st.el.querySelector<HTMLButtonElement>(".explore-open")?.click());
                overlay.append(root);
                return { k: st.k, root, parts, shown: false };
            });
        /** Where the camera stands for each kind of station, as igloo frames each of its scenes differently. */
        const VIEWS: Record<string, { x: number; y: number; z: number; ty: number; roll: number }> = {
            castle: { x: 3.4, y: 1.7, z: 8.8, ty: 0.75, roll: 0 },
            relic: { x: 0, y: 0.35, z: 6.2, ty: -0.15, roll: 0.02 },
            stair: { x: 0, y: 1.3, z: 6.6, ty: 0.05, roll: 0 },
            stack: { x: 0, y: 3.4, z: 5.9, ty: 0.15, roll: 0 },
            seals: { x: 0, y: -0.1, z: 3.5, ty: -0.4, roll: 0 },
            tome: { x: 0, y: 1.75, z: 2.3, ty: -0.35, roll: 0 },
            motes: { x: 0, y: 1.2, z: 8, ty: 0.4, roll: 0 },
        };
        const viewOf = (k: number) => {
            const v = VIEWS[blocks[k]?.dataset.world ?? ""] ?? { x: 0, y: 3, z: NEAR, ty: -0.7, roll: 0 };
            // A phone's screen is tall and narrow: the camera stands further back and nearer the middle, so the piece
            // is seen whole in the upper half, above the words.
            // The book lies low on its desk: looked at a little higher up, it comes down from under the header.
            const down = blocks[k]?.dataset.world === "tome" ? -0.17 : 0.3;
            return w < 900 ? { ...v, x: v.x * 0.35, y: v.y * 1.15, z: v.z * 1.6, ty: v.ty - down } : v;
        };
        const corner = overlay.querySelector<HTMLElement>("[data-corner]")!;
        const counter = overlay.querySelector<HTMLElement>("[data-count]")!;
        const line = overlay.querySelector<HTMLElement>("[data-line]")!;
        let camX = 0;
        let camY = 0;
        let roll = 0;
        let prevF = fu;

        /** The station in view: its words come up, the corners say where along the path it is. */
        const show = (k: number) => {
            if (k === act) return;
            if (act >= 0 && soundOnRef.current) sound.current?.whoosh();
            blocks[act]?.removeAttribute("data-active");
            act = k;
            // Past the keep the world is mist with no ground: a fine grid of dots shows over it, as on igloo's.
            if (k > 0) root.setAttribute("data-void", "");
            else root.removeAttribute("data-void");
            const el = blocks[k]!;
            el.setAttribute("data-active", "");
            // All the station's words come in as igloo's do: their letters run through random glyphs, then settle.
            // (Not the explore panel hidden among them: scrambled now, it would be caught mid-way if opened.)
            el.querySelectorAll(".w-text > :not(.w-actions), .w-actions > a, .w-text .explore-open").forEach((x) => decode(x, 2400, 0.4));
            corner.innerText = el.dataset.label ?? "";
            counter.innerText = `${ROMAN[k] ?? k + 1} / ${ROMAN[N - 1] ?? N}`;
            decode(corner, 2400, 0.4);
            decode(counter, 2400, 0.4);
            // The frame's link for the part in view is marked.
            const own = el.closest("section[id]")?.id;
            document.querySelectorAll<HTMLAnchorElement>(".hud-nav a").forEach((link) => {
                if (link.hash === `#${own}`) link.setAttribute("aria-current", "location");
                else link.removeAttribute("aria-current");
            });
        };

        let frame = 0;
        let shadowTurn = 0;
        let last = 0;
        let time = 0;
        // Quality that follows the machine: every second the frame rate is read, and while it is below 55 the
        // shadows get coarser, then the resolution steps down, never below 80% of where it started. Once the
        // frames come easily again (a heavy station passed) it steps back up, so one hard moment does not leave the
        // whole world soft; not within a minute of a step down, so it does not swing to and fro. The shadows stay: to
        // switch them off would compile every material anew.
        let frames = 0;
        let spent = 0;
        let slow = 0;
        let fast = 0;
        let downAt = -1e9;
        const dprTop = dpr;
        const dprFloor = Math.max(0.875, dpr * 0.8);
        const adapt = (now: number) => {
            // A single stall (something being fetched or compiled) says nothing about how fast the card draws.
            const gap = now - last;
            if (gap < 80) {
                frames++;
                spent += gap;
            }
            // Acted on only at rest: a new size makes every buffer again, which would stall a change half way.
            if (spent < 1000 || Math.abs(target - fu) > 1e-3) return;
            const fps = (frames * 1000) / spent;
            frames = spent = 0;
            // Two slow seconds in a row, so a passing one does not blur the picture for good.
            slow = fps < 55 && !document.hidden ? slow + 1 : 0;
            fast = fps > 58.5 && !document.hidden ? fast + 1 : 0;
            if (fast >= 4 && dpr < dprTop && now - downAt > 60000) {
                fast = 0;
                dpr = Math.min(dprTop, dpr + 0.125);
                renderer.setPixelRatio(dpr);
                composer?.setPixelRatio(dpr);
                measure();
                return;
            }
            if (slow < 2) return;
            slow = 0;
            // Sharpness first: on a slow machine the shadows' detail goes, then the resolution.
            if (sun.shadow.mapSize.x > 1024) {
                sun.shadow.mapSize.set(1024, 1024);
                sun.shadow.map?.dispose();
                sun.shadow.map = null;
            } else if (dpr > dprFloor + 1e-6) {
                downAt = now;
                dpr = Math.max(dprFloor, dpr - 0.125);
                renderer.setPixelRatio(dpr);
                composer?.setPixelRatio(dpr);
                measure();
            }
        };
        const loop = (now: number) => {
            frame = requestAnimationFrame(loop);
            if (now > since) adapt(now);
            const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
            last = now;
            const moving = !still.matches;
            if (moving) time += dt;

            // Left alone inside a station's own stretch, the path stays where it is. Left in the middle of a change, it goes
            // back to the end of the station being left or on to the next one, whichever is nearer.
            if (!(drag && drag.touch)) {
                // The speed carries the path on, and fades: 0.97 of it kept every sixtieth of a second.
                // Speed carried in from before cannot sweep the reader through the portal: there it is held low.
                if (pace() < 0.1) sv = Math.max(-0.06, Math.min(0.06, sv));
                // Nor past the pieces of a station that shows several: there it stops, and settles on the next (below).
                const at = wrap(target);
                if (sv && at % 1 < CHOREO - 1e-3 && pieceStep(Math.floor(at))) {
                    sv = 0;
                    lastInput = now - 1300;
                }
                target += sv * dt;
                sv *= Math.pow(0.97, dt * 60);
                if (Math.abs(sv) < 1e-4) sv = 0;
            }
            // Settling waits, as igloo's does, until the reader has left the wheel alone for a while.
            if (!(drag && drag.touch) && now - lastInput > 1400 && Math.abs(sv) < 0.08) {
                const k0 = Math.floor(target + 1e-6);
                const u = target - k0;
                // Not inside the portal: there the reader goes on or back only by scrolling.
                // Nor in a flight from one station to the next: stopped there, the camera stays where it is.
                const step = pieceStep(((k0 % N) + N) % N);
                // Stopped between two pieces, it goes on to the next one the way the reader was going, or back if they
                // had hardly left.
                const on = lastDir > 0 ? Math.floor(u / step + 0.75) : Math.ceil(u / step - 0.75);
                if (step && u < CHOREO) target += (k0 + on * step - target) * (1 - Math.exp(-dt * 3));
                else if (u > CHOREO + 1e-4 && pace() >= 0.1 && !glideOf(((k0 % N) + N) % N)) {
                    // Past a third of the change the way the reader was going, it carries on; short of that, it goes back.
                    const into = (u - CHOREO) / (1 - CHOREO);
                    const goal = (lastDir > 0 ? into > 0.33 : into > 0.67) ? k0 + 1 : k0 + CHOREO;
                    target += (goal - target) * (1 - Math.exp(-dt * 2)); // most of the way in about 1.5 s, as igloo's 2 s settle
                }
            }
            if (moving) {
                // igloo's two followers, per sixtieth of a second: lead takes 0.075 of the way to target, but no more
                // than 100 wheel pixels' worth; fu takes 0.15 of the way to lead.
                const per = (c: number) => 1 - Math.pow(1 - c, dt * 60);
                const cap = 100 * WHEEL * Math.max(pace(), 0.25) * dt * 60;
                lead += Math.max(-cap, Math.min(cap, (target - lead) * per(0.075)));
                fu += (lead - fu) * per(0.15);
                if (Math.abs(target - fu) < 1e-4) lead = fu = target;
            } else lead = fu = target;
            const vel = dt ? (fu - prevF) / dt : 0;
            // Round the loop: both brought back into 0..N together, so nothing between them changes.
            const lap = Math.floor(Math.min(target, fu) / N);
            if (lap) {
                target -= lap * N;
                lead -= lap * N;
                fu -= lap * N;
            }
            prevF = fu;
            const f = wrap(fu);
            line.style.setProperty("--p", (f / N).toFixed(4));

            const k = 1 - Math.exp(-dt * 2.5);
            camX += (px * 0.7 - camX) * k;
            camY += (-py * 0.35 - camY) * k;
            roll += (Math.max(-1, Math.min(1, vel)) * 0.04 - roll) * k;
            /** The camera at station `at`, `push` nearer (negative: farther back). */
            const pose = (cam: THREE.PerspectiveCamera, at: number, push: number, orbit = 0) => {
                // The keep is on the ground; everything after it floats in the mist, VOID above.
                const lift = clamp01(at) * VOID;
                // Each station seen from its own place (VIEWS), blended while gliding between two.
                const k0 = Math.max(0, Math.min(N - 1, Math.floor(at)));
                const k1 = Math.min(N - 1, k0 + 1);
                const fr = clamp01(at - k0);
                const v0 = viewOf(k0);
                const v1 = viewOf(k1);
                const vx = v0.x + (v1.x - v0.x) * fr;
                const vy = v0.y + (v1.y - v0.y) * fr;
                const vz = v0.z + (v1.z - v0.z) * fr;
                const vt = v0.ty + (v1.ty - v0.ty) * fr;
                const vr = v0.roll + (v1.roll - v0.roll) * fr;
                // Scrolling through a station, the camera goes a little way round it and in.
                // The camera holds still at every station: no turning round or nearing with the scroll. Only over the
                // keep does the scroll move it, drawing it back to show more of the moor.
                const atKeep = Math.floor(at + 1e-6) === 0 ? orbit : 0;
                orbit = 0;
                push -= atKeep * 5;
                const ang = orbit * 0.5;
                const ox = vx * Math.cos(ang) + (vz - push - orbit * 1.4) * Math.sin(ang);
                const oz = -vx * Math.sin(ang) + (vz - push - orbit * 1.4) * Math.cos(ang);
                // Over the keep the camera never quite rests: a slow drift side to side and up and down, as if held.
                const keepNear = 1 - clamp01(at);
                const driftX = Math.sin(time * 0.07) * 0.9 * keepNear;
                const driftY = Math.sin(time * 0.11 + 1.3) * 0.25 * keepNear;
                cam.position.set(camX + ox + driftX, camY + vy + lift - orbit * 0.4 + driftY, -at * GAP + oz);
                cam.lookAt(camX * 0.3 + vx * 0.15, vt + lift, -at * GAP - 0.5 - push);
                cam.rotateZ(roll + vr);
                cam.updateMatrixWorld();
            };
            // Before anything below sets this frame's scene up: what it leaves behind is all set again, and drawn over. Only
            // while the page is at rest, so it never takes time from a change.
            if (rehearsal && Math.abs(target - fu) < 1e-3) {
                const { k: rk, done } = rehearsal;
                rehearsal = null;
                from = Math.max(0, rk - 1);
                next = rk;
                sunFor = -1;
                stations.forEach((st) => {
                    st.group.visible = st.k === rk;
                    st.group.position.copy(st.home);
                });
                for (const gl of glides) gl.way.group.visible = gl.k === rk;
                // What only shows later (a marker, a turning page), or lies outside this view, is drawn as well.
                const shown: (() => void)[] = [];
                stations[rk]!.group.traverse((o) => {
                    const { visible, frustumCulled } = o;
                    if (visible && !frustumCulled) return;
                    o.visible = true;
                    o.frustumCulled = false;
                    shown.push(() => {
                        o.visible = visible;
                        o.frustumCulled = frustumCulled;
                    });
                });
                pose(camera, from, 0, 1);
                pose(camB, rk, 0);
                if (rk > 0) voidBg.draw(renderer);
                renderer.shadowMap.autoUpdate = true;
                if (cut && composer) {
                    // The change to it itself, half way through.
                    cut.progress = 0.5;
                    cut.render(renderer, composer.renderTarget1);
                } else {
                    setVoid(rk > 0);
                    sunAt(rk);
                    lightUp(camB);
                    renderer.render(scene, camB);
                }
                renderer.setRenderTarget(null);
                shown.forEach((back) => back());
                shadowTurn = -1; // the shadows of the station in view, drawn again with it
                done();
            }
            /**
             * The flight into the end, along one smooth curve through set points, slowly, with the scroll: the end
             * lies below three gates stacked high over it, so the camera goes up from the last writing station to
             * stand over the top gate, then comes straight down through the centres of all three (each pulling
             * itself together as the camera nears it), looking down on the plinth and its mark far below the whole
             * way, and last down and round to stand square before the mark in the middle of the screen. `u` 0..1
             * along it (1: at rest, where `sNow`, the end's own stretch, turns the camera a little round the mark).
             * Returns how far the floor and the motes have come up, 0 to 1.
             */
            const flyPortal = (u: number, sNow: number) => {
                const end = stations[N - 1]!;
                end.group.updateMatrixWorld();
                const mw = end.group.matrixWorld;
                pl.copy(MARK_CENTRE).applyMatrix4(mw);
                // At rest: straight before the mark and a little above it. On a phone the words fill the lower half:
                // the camera stands farther back, so the mark is seen up in the top half.
                // No turn once there: the reader should end square on the mark, however far they scroll.
                const narrow = w < 900;
                // Nearly level, as igloo's: the slate mark stands against the pale mist, the floor below it; on a wide
                // screen a little to its left, clear of the words.
                pa.set(narrow ? 0 : -0.9, narrow ? 1.6 : 1.1, narrow ? 10 : 7.6).add(pl);
                ahead.set(narrow ? 0 : -0.9, narrow ? -1.9 : -0.2, 0).add(pl);
                if (u <= 0) {
                    pose(camera, N - 2, 0, sNow);
                } else {
                    pose(camera, N - 2, 0, 1);
                    // Where the station's own view left the camera: the flight starts from exactly there (below).
                    startP.copy(camera.position);
                    startQ.copy(camera.quaternion);
                    const k = flight.points;
                    k[0]!.copy(camera.position);
                    // Up and over to stand high above the top gate, then straight down through the centres of all three
                    // to just over the plinth, then down and round to stand before the mark.
                    k[1]!.copy(PORTALS[0]!).applyMatrix4(mw);
                    k[1]!.y += 9;
                    PORTALS.forEach((g, n) => k[2 + n]!.copy(g).applyMatrix4(mw));
                    k[5]!.copy(MARK_CENTRE);
                    k[5]!.y += 5.2;
                    k[5]!.applyMatrix4(mw);
                    k[5]!.z += 0.6;
                    k[6]!.copy(pa);
                    // Where along the curve (its 6 spans) for each share of the flight: a long first one, to turn down slowly.
                    const keys = [0, 0.3, 0.45, 0.58, 0.71, 0.85, 1];
                    let n = 0;
                    while (n < 5 && u > keys[n + 1]!) n++;
                    const v = clamp01((u - keys[n]!) / (keys[n + 1]! - keys[n]!));
                    flight.getPoint((n + v) / 6, camPos);
                    // Where the eyes are: straight down the drop through the gates onto the plinth far below, then onto the mark.
                    const ease = (x: number) => x * x * (3 - 2 * x);
                    b2.copy(MARK_CENTRE);
                    b2.y -= 1.8; // the plinth, from above
                    b2.applyMatrix4(mw);
                    lookAt.copy(b2).lerp(ahead, ease(clamp01((u - 0.82) / 0.18)));
                    camera.position.copy(camPos);
                    camera.position.x += camX * 0.4;
                    camera.position.y += camY * 0.3 * clamp01((u - 0.9) / 0.1);
                    // Looking down, "up" on the screen is the way on (-z); level, it is the sky. Blended by how far down.
                    tmp.copy(lookAt).sub(camera.position).normalize();
                    const down = clamp01(-tmp.y);
                    camera.up.set(0, 1 - down, -down).normalize();
                    camera.lookAt(lookAt);
                    camera.up.set(0, 1, 0);
                    // Over the first part of the way the camera eases out of the station's own view and turns evenly from the
                    // book to the drop, while the first gate comes out of the mist below it.
                    const lead = ease(clamp01(u / 0.34));
                    if (lead < 1) {
                        camera.position.lerpVectors(startP, camera.position, lead);
                        // (Not slerpQuaternions: it writes its first view over the second when that is the camera's own.)
                        camera.quaternion.slerp(startQ, 1 - lead);
                    }
                    camera.updateMatrixWorld();
                }
                // The gates, then the floor and the motes under them, come up as the camera turns to look down on them.
                ARRIVE.value = THREE.MathUtils.smoothstep(u, 0.03, 0.3);
                return THREE.MathUtils.smoothstep(u, 0.12, 0.42);
            };
            /**
             * From one station to the next, one camera on one curve instead of the cut, `u` 0..1 along it. From the
             * stair: up and round past the tower's top, high over the gap, then banking
             * down onto the device. Every other flight: the crane move of arcWay, the eyes handing over steadily from
             * the piece left behind to the next one. Either way it settles into the next station's own view.
             */
            const flyOver = (u: number, sNow: number, gl: Glide) => {
                const a = stations[from]!.home;
                const b = stations[next]!.home;
                pose(camB, next, 0);
                pose(camera, from, 0, sNow);
                p0.set(0, 0, -8).applyQuaternion(camera.quaternion).add(camera.position);
                ahead.set(0, 0, -8).applyQuaternion(camB.quaternion).add(camB.position);
                const g = overGap.points;
                g[0]!.copy(camera.position);
                g[5]!.copy(camB.position);
                const l = gaze.points;
                l[0]!.copy(p0);
                l[5]!.copy(ahead);
                if (gl.over) {
                    overWay(a, b, g);
                    landed.set(b.x, b.y + FLOOR, b.z);
                    // The eyes hold on the column while the camera goes round it, so it turns against the mist behind;
                    // then they hand over across the gap to the device and settle into its own view. Always on something
                    // five or more away, so the view never whips.
                    l[1]!.set(a.x, a.y + FLOOR + 2.2, a.z);
                    l[2]!.set(a.x, a.y + FLOOR + 3.4, a.z);
                    l[3]!.copy(a).lerp(b, 0.7).setY(b.y + FLOOR + 0.5);
                    l[4]!.copy(landed);
                } else {
                    arcWay(g);
                    // The eyes go from the piece left behind to the next at an even pace, dipping a little at the top
                    // of the arc so the camera looks down across the gap rather than over it.
                    [0.1, 0.4, 0.74, 0.93].forEach((t, n) => {
                        l[n + 1]!.lerpVectors(p0, ahead, t);
                        l[n + 1]!.y -= Math.sin(Math.PI * t) * 1.2;
                    });
                }
                overGap.getPointAt(u, camPos);
                gaze.getPointAt(u, lookAt);
                camera.position.copy(camPos);
                camera.lookAt(lookAt);
                // The lens widens a little at the top of the arc, so the height and the gap are felt, and closes again.
                camera.fov = 40 + Math.sin(Math.PI * u) ** 2 * 9;
                camera.updateProjectionMatrix();
                // A little bank into the turn, most at the top of the arc and none at either end.
                camera.rotateZ(roll + Math.sin(Math.PI * u) ** 2 * 0.07);
                // Eased toward that, most in the middle of the flight; at either end it is exact, so the views meet.
                if (!glide) glide = { p: camera.position.clone(), q: camera.quaternion.clone() };
                const hold = Math.sin(Math.PI * u) * Math.exp(-dt * 3);
                glide.p.lerp(camera.position, 1 - hold);
                glide.q.slerp(camera.quaternion, 1 - hold);
                camera.position.copy(glide.p);
                camera.quaternion.copy(glide.q);
                camera.updateMatrixWorld();
            };
            let now0: number;
            // Where along the path: the station (from), how far through its own stretch (s), how far into the change (tp).
            from = Math.max(0, Math.min(N - 1, Math.floor(f + 1e-6)));
            next = (from + 1) % N;
            const p = f - from;
            const s = clamp01(p / CHOREO);
            const tc = clamp01((p - CHOREO) / (1 - CHOREO));
            const tp = tc * tc * (3 - 2 * tc);
            changing = tp;
            // From one project to the next: no change of scene, the stones roll up through the same view.
            const rolling = next > from && stations[from]!.el.dataset.world === "relic" && stations[next]!.el.dataset.world === "relic";
            rollStep = rolling ? tp : -1;
            // Into the end through the portal, and the end itself: one camera on its own path (see flyPortal).
            const lastIsMotes = stations[N - 1]!.el.dataset.world === "motes";
            const atEnd = lastIsMotes && from === N - 1;
            const flying = lastIsMotes && from === N - 2;
            // No words while the camera flies through the portal: only the rings, as igloo's.
            const flightOn = glideOf(from);
            const gliding = !!flightOn && next === from + 1;
            root.toggleAttribute("data-flight", (flying || gliding) && tp > 0.06 && tp < 0.93);
            sunFor = -1;
            // The mist hangs in view the whole time at the stair and at the device, so it neither pops in when the flight
            // starts nor vanishes once there; it leaves only with the device's own view, in the cut to the next station.
            // Leaves along a flight that starts from the end of another one are there from that first flight on.
            for (const gl of glides) {
                const on = from === gl.k || from === gl.k + 1 || (from === gl.k - 1 && !!glideOf(from));
                gl.way.group.visible = on;
                if (!on) continue;
                if (!gl.placed) {
                    // Strewn along the flight's own curve, from where the two stations' cameras stand.
                    const pts = overGap.points.map((v) => v.clone());
                    pose(scout, gl.k, 0);
                    pts[0]!.copy(scout.position);
                    pose(scout, gl.k + 1, 0);
                    pts[5]!.copy(scout.position);
                    if (gl.over) overWay(stations[gl.k]!.home, stations[gl.k + 1]!.home, pts);
                    else arcWay(pts);
                    gl.way.place(stations[gl.k]!.home, stations[gl.k + 1]!.home, new THREE.CatmullRomCurve3(pts).getSpacedPoints(40));
                    gl.placed = true;
                }
                gl.way.tick(time);
            }
            if (!flying && !atEnd) ARRIVE.value = 0;
            if (!gliding && glide) {
                glide = null;
                camera.fov = 40;
                camera.updateProjectionMatrix();
            }
            if (gliding) {
                if (cut) cut.progress = 0;
                flyOver(tp, s, flightOn!);
                now0 = tp >= 0.5 ? next : from;
                // The light goes over with the camera, not all at once.
                sunFor = tp;
                if (!cut) {
                    setVoid(true);
                    sunAt(from, next, tp);
                }
            } else if (flying) {
                if (cut) cut.progress = 0;
                THROUGH.value = flyPortal(tp, s);
                // The light goes down with the camera, while it is between the two.
                sunFor = clamp01((tp - 0.15) / 0.35);
                now0 = tp >= 0.9 ? N - 1 : from;
                if (!cut) {
                    setVoid(true);
                    sunAt(from, next, sunFor);
                }
            } else if (atEnd && cut) {
                // From the end round to the keep: the same cut as between any two, the end's camera drawing back.
                cut.progress = tp;
                THROUGH.value = 1;
                flyPortal(1, s);
                camera.translateZ(tp * 3.2);
                camera.updateMatrixWorld();
                pose(camB, 0, 0);
                now0 = tp >= 0.5 ? 0 : N - 1;
            } else if (atEnd) {
                // Phone: the mist closes over the end and opens on the keep.
                THROUGH.value = 1;
                if (tp < 0.5) flyPortal(1, s);
                else pose(camera, 0, 0, 0);
                fog.density = 0.04 + Math.sin(Math.PI * tp) ** 2 * 0.09;
                setVoid(tp < 0.5);
                sunAt(tp < 0.5 ? N - 1 : 0);
                now0 = tp >= 0.5 ? 0 : N - 1;
            } else if (rolling) {
                if (cut) cut.progress = 0;
                pose(camera, from, 0, s * (1 - tp));
                now0 = tp >= 0.5 ? from + 1 : from;
            } else if (cut) {
                cut.progress = tp;
                // The camera pulls back from the station being left, and the next one is first seen close.
                pose(camera, from, 0, s);
                pose(camB, next, 0);
                now0 = tp >= 0.5 ? next : from;
            } else {
                // Phone: one camera gliding along; between two stations the mist closes in and opens again.
                // (Rolling projects are handled above.)
                pose(camera, from + tp, 0, s * (1 - tp));
                fog.density = 0.04 + Math.sin(Math.PI * tp) ** 2 * 0.09;
                setVoid(from + tp >= 0.5);
                sunAt(Math.round(from + tp));
                now0 = tp >= 0.5 ? from + 1 : from;
            }
            show(Math.max(0, Math.min(N - 1, now0)));
            sky.position.copy(camera.position);
            voidBg.uniforms.uTime.value = time;
            voidBg.uniforms.uProgress.value = f;
            if (cut) cut.time = time;
            (land.userData.wind as THREE.IUniform).value = time;
            if (print) print.time = time;
            // The ground comes in from under the keep once the keep has formed.
            const keepT = stations[0] && stations[0].since >= 0 ? (moving ? time - stations[0].since : 99) : 0;
            (land.userData.reveal as THREE.IUniform).value = keepT < 3.0 ? 0 : keepT > 8.0 ? 999 : keepT < 6.0 ? ((keepT - 3.0) / 3.0) * 40 : 40 + (keepT - 6.0) * 22;
            if (ground.visible) land.userData.tick(time, keepT);

            ray.setFromCamera(ndc, cut && cut.progress >= 0.5 ? camB : camera);
            const over = !drag && act !== 0 && movedAt > 0 && overPiece();
            // The pointer over the station in view: the pieces under it lift and glow; the motes part round it.
            const here = stations[act];
            if (here && !phone) {
                here.group.updateMatrixWorld();
                inv.copy(here.group.matrixWorld).invert();
                // While the pointer is on the page, held still or not: igloo keeps a hovered piece lit until the pointer leaves.
                const live = movedAt > 0;
                let hitLocal: THREE.Vector3 | null = null;
                if (live && here.parts.length) {
                    const hits = ray.intersectObjects(here.parts.map((pt) => pt.mesh), false);
                    if (hits[0]) hitLocal = hits[0].point.clone().applyMatrix4(inv);
                }
                if (hitLocal !== lastHit || hitLocal) here.parts.forEach((pt) => pt.hoverAt(hitLocal));
                lastHit = hitLocal;
                here.point?.(live ? localRay.copy(ray.ray).applyMatrix4(inv) : null);
            }
            if (over !== hovering && !drag) {
                hovering = over;
                root.style.cursor = over ? "pointer" : "";
            }

            stations.forEach((st) => {
                // Only the station in view is drawn, and the next one while the change to it runs.
                // Where the camera will fly on to the next one, that one is there before it leaves, so nothing pops in: the
                // end's gates coming out of the mist, any other risen from below (see rise).
                const coming = st.k === from + 1 && !!glideOf(from);
                const early = (st.k === N - 1 && from === N - 2 && st.el.dataset.world === "motes") || coming;
                st.group.visible = st.k === from || (st.k === next && (changing > 0.001 || early));
                if (!st.group.visible) return;
                if (st.since < 0) st.since = time;
                // The station's own choreography, by how far the reader has scrolled through it.
                const own = st.k === from ? clamp01((f - from) / CHOREO) : 0;
                st.scrub?.(own);
                // The words that go with the piece in front take each other's place as it does.
                const front = Math.round(own * (st.each.length - 1));
                if (st.each.length && front !== st.front) {
                    st.each[st.front]?.removeAttribute("data-on");
                    st.each[front]!.setAttribute("data-on", "");
                    if (st.k === act) decode(st.each[front]!, 900, 0.3);
                    st.front = front;
                }
                const t = st.since < 0 ? 0 : moving ? time - st.since : 10;
                // The keep stays whole as the page leaves it: the camera draws back from it instead (see pose).
                st.parts.forEach((part) => part.update(t));
                if (st.since >= 0) st.tick?.(moving ? time : 0, t);
                st.hover += ((st.k === act && hovering ? 1 : 0) - st.hover) * (1 - Math.exp(-dt * 6));
                st.group.rotation.y = 0;
                // The rolling projects: the one being left rolls up and out, the next rolls up into its place.
                st.group.position.copy(st.home);
                // It comes up out of the mist behind the one in view as the reader scrolls through that one; behind the
                // stair and the device only once the camera has left, so nothing stands behind what is being read.
                const upBy = pieceStep(from) && st.el.dataset.world !== "tome" ? changing / 0.4 : (f - from) / CHOREO / 0.75;
                if (coming) st.group.position.y -= (1 - smooth(clamp01(upBy))) * (st.el.dataset.world === "seals" ? 28 : 14);
                st.group.rotation.x = 0;
                st.group.rotation.z = 0;
                if (rollStep >= 0 && (st.k === from || st.k === next)) {
                    const here = stations[from]!.home;
                    const up = st.k === from ? rollStep : rollStep - 1;
                    // Far enough to start and end wholly out of the frame: half the view's height at the relic's
                    // distance, plus the crystal's own half height and a margin.
                    const roll = Math.tan((camera.fov * Math.PI) / 360) * viewOf(st.k).z + 2.2;
                    st.group.position.set(st.home.x, here.y + up * roll, here.z);
                    // Rolling up through the frame with the scroll, as igloo's crystals pass: turning over about the
                    // horizontal, its foot coming up toward the camera as it rises (and back down, scrolling back).
                    st.group.rotation.x = -up * Math.PI * 0.55;
                    st.group.rotation.z = up * 0.06;
                }
                st.group.scale.setScalar(st.base * (1 + st.hover * 0.03));
            });

            // Numerals joined by hairlines on the keep's blocks the pointer lifts, as igloo numbers the blocks under it.
            const keep = stations[0];
            const keepHover = act === 0 && !!keep?.hovered?.();
            if (keep?.nodes && nodeSvg && keepHover && from === 0 && changing < 0.5) {
                keep.nodes(nodePts);
                keep.group.updateMatrixWorld();
                const viewCam = cut && cut.progress >= 0.5 ? camB : camera;
                const xy = nodePts.map((v) => {
                    tmp.copy(v).applyMatrix4(keep.group.matrixWorld).project(viewCam);
                    return [(tmp.x * 0.5 + 0.5) * w, (-tmp.y * 0.5 + 0.5) * h] as const;
                });
                nodeLine.setAttribute("points", xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
                nodeTexts.forEach((tx, i) => {
                    const at = xy[i];
                    if (!at) return;
                    tx.setAttribute("x", (at[0] + 8).toFixed(1));
                    tx.setAttribute("y", (at[1] - 8).toFixed(1));
                });
                nodeSvg.style.opacity = (1 - changing * 2).toFixed(3);
            } else if (nodeSvg) nodeSvg.style.opacity = "0";

            // The callouts drawn to the piece in view: its name up to the left, its facts to the right, the way in below.
            callouts.forEach((c) => {
                const st = stations[c.k]!;
                const near = c.k === act ? clamp01(1 - (c.k === from ? changing : 1 - changing) * 2.5) : 0;
                c.root.style.opacity = near.toFixed(3);
                c.root.style.visibility = near > 0.01 ? "visible" : "hidden";
                // As they come into view, the callouts' letters settle out of random glyphs.
                const shown = near > 0.01;
                if (shown && !c.shown) c.parts.forEach((part) => decode(part.el, 2400, 0.4));
                c.shown = shown;
                if (near <= 0.01) return;
                const viewCam = cut && cut.progress >= 0.5 ? camB : camera;
                st.group.updateMatrixWorld();
                c.parts.forEach((part) => {
                    tmp.set(part.anchor[0], FLOOR + part.anchor[1], 0);
                    if (st.anchorOffset) tmp.add(st.anchorOffset);
                    tmp.applyMatrix4(st.group.matrixWorld).project(viewCam);
                    const px0 = (tmp.x * 0.5 + 0.5) * w;
                    const py0 = (-tmp.y * 0.5 + 0.5) * h;
                    const [dx, dy] = part.off;
                    part.el.style.translate = `${(px0 + dx).toFixed(1)}px ${(py0 + dy).toFixed(1)}px`;
                    part.line.style.translate = `${px0.toFixed(1)}px ${py0.toFixed(1)}px`;
                    part.line.style.width = `${Math.hypot(dx, dy).toFixed(1)}px`;
                    part.line.style.rotate = `${Math.atan2(dy, dx).toFixed(4)}rad`;
                });
            });

            // Fog drifts.
            if (moving && ground.visible) {
                banks.forEach((b) => (b.s.position.x = b.x0 + Math.sin(time * 0.05 * b.v + b.x0) * 6));
            }

            if (f > 0) voidBg.draw(renderer);
            // Shadows move slowly: worked out every other frame, every third over the moor. Not in a cut, where each of its two views has its own.
            shadowTurn = (shadowTurn + 1) % (f < 0.6 ? 3 : 2);
            renderer.shadowMap.autoUpdate = !!cut && cut.progress > 0 && cut.progress < 1;
            renderer.shadowMap.needsUpdate = shadowTurn === 0;
            if (composer) composer.render();
            else {
                lightUp(camera);
                renderer.render(scene, camera);
            }
        };
        frame = requestAnimationFrame(loop);
        // The intro waits for the hero's picture: the keep is in it from the first frame.
        requestAnimationFrame(() => setWorldReady(true));

        return () => {
            setWorldReady(false);
            clearTimeout(lost);
            renderer.domElement.removeEventListener("webglcontextlost", onLost);
            cancelAnimationFrame(frame);
            warming++;
            THREE.DefaultLoadingManager.onLoad = () => {};
            window.removeEventListener("resize", measure);
            window.removeEventListener("hashchange", onHash);
            window.removeEventListener("wheel", onWheel);
            window.removeEventListener("keydown", onKey);
            document.removeEventListener("click", onClick, true);
            window.removeEventListener("pointermove", onMove);
            document.documentElement.removeEventListener("mouseleave", onLeave);
            window.removeEventListener("pointerdown", onDown);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            root.removeAttribute("data-stage");
            root.removeAttribute("data-void");
            root.removeAttribute("data-flight");
            callouts.forEach((c) => c.root.remove());
            stations.forEach((st) => st.dispose?.());
            root.style.cursor = "";
            blocks.forEach((b) => b.removeAttribute("data-active"));
            scene.traverse((o) => {
                const m = o as THREE.Mesh;
                if (m.geometry !== BOX) m.geometry?.dispose();
                (m.material as THREE.Material | undefined)?.dispose?.();
            });
            [stoneBump, clothBump, windMap, mats.soft, scene.environment!].forEach((t) => t.dispose());
            composer?.dispose();
            voidBg.dispose();
            renderer.dispose();
            renderer.forceContextLoss();
            renderer.domElement.remove();
        };
    }, []);

    if (dead) throw new Error("The graphics card was lost and did not come back");

    return (
        <>
            <div ref={ref} aria-hidden="true" className="world" />
            {/* The lower corners: the station in view and the way on at the left, the count and the path's line at the right. */}
            <div ref={hud} className="w-hud">
                <svg aria-hidden="true" data-nodes className="w-nodes">
                    <polyline points="" />
                    {["XXI", "XIV", "XXXVII", "IX", "LIV", "XVII"].map((n) => (
                        <text key={n}>{`+ ${n}`}</text>
                    ))}
                </svg>
                <div className="w-hud-bl">
                    <p aria-hidden="true" data-corner className="label text-[var(--fg)]" />
                    <p aria-hidden="true" className="label w-hint">
                        <span className="by-mouse">Scroll down to discover</span>
                        <span className="by-touch">Swipe up to explore</span>
                    </p>
                    <button type="button" className="w-sound label" aria-pressed={soundOn} onClick={toggleSound}>
                        <span aria-hidden="true" className="w-sound-bars" data-on={soundOn || undefined}>
                            <span />
                            <span />
                            <span />
                        </span>
                        <span className="w-sound-word">Sound: {soundOn ? "On" : "Off"}</span>
                    </button>
                </div>
                <div className="w-hud-br">
                    <button type="button" className="w-step" data-dir="up" aria-label="Back" onClick={() => step.current(-1)} />
                    <p aria-hidden="true" data-count className="label tabular-nums" />
                    <span aria-hidden="true" data-line className="w-line" />
                    <button type="button" className="w-step" data-dir="down" aria-label="Next" onClick={() => step.current(1)} />
                </div>
            </div>
        </>
    );
}
