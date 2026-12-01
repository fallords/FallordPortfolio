import * as THREE from "three";

/*
 * The henge's shaders, after igloo.inc's end scene (re-written, not copied): the engraved disc of travelling noise
 * rings with triangle etching, the ribbon of smoke, motes drawn as little lit spheres, and the stones' glowing seams.
 * Each takes shared uniforms (time, scroll) that the station sets once a frame; nothing here allocates per frame.
 */

export type Uniform<T> = { value: T };

/** Colour of igloo's electric glow: a cold blue-white. */
const GLOW = "vec3(0.7, 0.8, 1.0)";

/**
 * The floor the stones stand on: a disc engraved with bands where a noise field forms rings travelling outward,
 * fine triangle lines etched inside the bands, fading toward the rim. `scroll` pushes the rings outward too.
 */
export function engravedDisc(radius: number, noise: THREE.Texture, time: Uniform<number>, scroll: Uniform<number>) {
    const geo = new THREE.CircleGeometry(radius, 96);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: time, uScroll: scroll, uNoise: { value: noise }, uOpacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }`,
        fragmentShader: /* glsl */ `
            uniform float uTime, uScroll, uOpacity;
            uniform sampler2D uNoise;
            varying vec2 vUv;
            // Thin lines of an equilateral triangle grid: three families of parallel lines, kept a pixel wide.
            float triangles(vec2 p) {
                float a = p.y;
                float b = dot(p, vec2(0.8660254, 0.5));
                float c = dot(p, vec2(0.8660254, -0.5));
                vec3 d = abs(fract(vec3(a, b, c) + 0.5) - 0.5) / fwidth(vec3(a, b, c));
                return 1.0 - clamp(min(d.x, min(d.y, d.z)), 0.0, 1.0);
            }
            void main() {
                float y = length(vUv - 0.5) * 2.0;
                float t = uTime * 0.02;
                float n = texture2D(uNoise, vUv * 0.25 + vec2(t, -t)).r * texture2D(uNoise, vUv * 0.8 - vec2(t * 0.7, t * 0.4)).r;
                // Rings of noise travelling outward with time, and with the scroll.
                float band = sin(n * 13.0 + uTime + uScroll * 8.0 - y * 10.0) * 0.5 + 0.5;
                float mask = smoothstep(0.17, 0.23, band) * (1.0 - band * 0.75);
                float tri = triangles(vUv * 30.0 + n * 0.6);
                float alpha = tri * mask * 1.1 + pow(mask, 5.0) * 0.5 + smoothstep(0.55, 0.9, y) * 0.12;
                alpha *= 1.0 - smoothstep(0.78, 1.0, y);       // fades toward the rim
                alpha *= smoothstep(0.08, 0.2, y) * 0.8 + 0.2;  // quieter under the fire
                gl_FragColor = vec4(${GLOW} * 1.5, clamp(alpha * uOpacity, 0.0, 1.0));
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    return new THREE.Mesh(geo, mat);
}

/**
 * A ribbon of smoke round the henge: an open band whose alpha is three octaves of scrolling noise multiplied,
 * so only where all three agree does a wisp show; soft at its top and bottom edges, waving a little.
 */
export function smokeRing(radius: number, height: number, noise: THREE.Texture, time: Uniform<number>, scroll: Uniform<number>) {
    const geo = new THREE.CylinderGeometry(radius, radius * 1.08, height, 72, 1, true);
    const mat = new THREE.ShaderMaterial({
        uniforms: { uTime: time, uScroll: scroll, uNoise: { value: noise } },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: /* glsl */ `
            uniform float uTime;
            varying vec2 vUv;
            void main() {
                vUv = uv;
                vec3 p = position;
                p.y += sin(uv.x * 6.2831853 * 3.0 + uTime * 0.6) * 0.09;
                p.xz *= 1.0 + sin(uv.x * 6.2831853 * 2.0 - uTime * 0.4) * 0.04;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }`,
        fragmentShader: /* glsl */ `
            uniform float uTime, uScroll;
            uniform sampler2D uNoise;
            varying vec2 vUv;
            void main() {
                // Whole repeats round the band, so the noise meets itself at the seam.
                vec2 uv = vec2(vUv.x * 4.0, vUv.y * 0.5);
                float t = uTime * 0.15 + uScroll * 0.8;
                float v = texture2D(uNoise, uv * vec2(3.0, 1.0) + vec2(-t, t * 0.7)).r;
                v *= texture2D(uNoise, uv * vec2(4.0, 1.4) + vec2(t * 0.6, -t * 0.45)).r;
                v *= texture2D(uNoise, uv * vec2(6.0, 2.0) + vec2(-t * 0.3, -t * 0.55)).r;
                v *= smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.55, vUv.y);
                float alpha = min(1.0, pow(v * 4.0, 3.0)) * 0.8;
                gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), alpha);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    return new THREE.Mesh(geo, mat);
}

/**
 * Points drawn as small lit spheres, as igloo's particle cloud: a normal from the point's own disc, lit from above,
 * greyish at rest and flashing blue-white by `heat` (fast or fresh motes), faded by `alpha`.
 * Attributes: position, size (world units), life = (heat, alpha). Fill them and set needsUpdate.
 */
export function litPoints(count: number) {
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const life = new Float32Array(count * 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("size", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("life", new THREE.BufferAttribute(life, 2));
    const scale: Uniform<number> = { value: 400 };
    const mat = new THREE.ShaderMaterial({
        uniforms: { uScale: scale },
        transparent: true,
        depthWrite: false,
        vertexShader: /* glsl */ `
            uniform float uScale;
            attribute float size;
            attribute vec2 life;
            varying vec2 vLife;
            void main() {
                vLife = life;
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = size * uScale / -mv.z;
                gl_Position = projectionMatrix * mv;
            }`,
        fragmentShader: /* glsl */ `
            varying vec2 vLife;
            void main() {
                vec2 p = gl_PointCoord * 2.0 - 1.0;
                float r2 = dot(p, p);
                if (r2 > 1.0 || vLife.y < 0.004) discard;
                vec3 n = vec3(p.x, -p.y, sqrt(1.0 - r2));
                float ramp = max(0.0, dot(normalize(vec3(-0.35, 0.75, 0.55)), n));
                vec3 c = mix(vec3(0.42, 0.47, 0.56), vec3(0.95, 0.97, 1.0), ramp);
                c = mix(c, ${GLOW} * 2.2, vLife.x * vLife.x);
                gl_FragColor = vec4(c, vLife.y);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    // Point sizes are in pixels: scale them by the drawing buffer's height, read as it is drawn.
    const buf = new THREE.Vector2();
    points.onBeforeRender = (renderer, _s, camera) => {
        renderer.getDrawingBufferSize(buf);
        const fov = (camera as THREE.PerspectiveCamera).fov ?? 40;
        scale.value = buf.y / (2 * Math.tan((fov * Math.PI) / 360));
    };
    return { points, pos, size, life, geo };
}

/**
 * The stones' material: the shared stone, with igloo's block glow added. Seams along every block's edges glow
 * blue-white, a faint pulse runs up them on its own, much brighter while `focus` (the stone's moment) is high, and a
 * block lifted by the pointer (its instance colour pushed above 1 by assemble) glows through.
 */
export function seamMaterial(base: THREE.MeshStandardMaterial, time: Uniform<number>, focus: Uniform<number>) {
    const mat = base.clone();
    mat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = time;
        shader.uniforms.uFocus = focus;
        shader.vertexShader = "varying vec3 vBox;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvBox = position;");
        shader.fragmentShader =
            "uniform float uTime;\nuniform float uFocus;\nvarying vec3 vBox;\n" +
            shader.fragmentShader.replace(
                "#include <emissivemap_fragment>",
                /* glsl */ `#include <emissivemap_fragment>
                vec3 ab = abs(vBox);
                float hi = max(ab.x, max(ab.y, ab.z));
                float lo = min(ab.x, min(ab.y, ab.z));
                float seam = smoothstep(0.36, 0.49, ab.x + ab.y + ab.z - hi - lo); // near an edge: two coords at the side
                float lifted = 0.0;
                #ifdef USE_COLOR
                    lifted = smoothstep(1.25, 2.2, max(vColor.r, max(vColor.g, vColor.b)));
                #endif
                float pulse = 0.5 + 0.5 * sin(vBox.y * 4.0 - uTime * 2.0);
                totalEmissiveRadiance += ${GLOW} * (seam * (0.12 * pulse + 1.3 * uFocus) + lifted * (0.3 + seam * 1.4));`,
            );
    };
    return mat;
}
