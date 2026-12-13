import * as THREE from "three";

/*
 * The stone circle's motes, drawn as little lit spheres after igloo.inc's end scene (re-written, not copied).
 */

export type Uniform<T> = { value: T };

/** Colour of igloo's electric glow: a cold blue-white. */
const GLOW = "vec3(0.7, 0.8, 1.0)";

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
