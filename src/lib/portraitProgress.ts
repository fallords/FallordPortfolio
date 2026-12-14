/*
 * Whether the 3D world (World.tsx) has drawn its first frame, for the intro screen to wait on. A module-level value
 * rather than context: the world and the intro sit in different parts of the tree, and only the intro ever reads it.
 */
let ready = false;
const listeners = new Set<(ready: boolean) => void>();

export function setWorldReady(value: boolean) {
    ready = value;
    listeners.forEach((listener) => listener(ready));
}

/** Calls `listener` now with the current value, then on every change. */
export function onWorldReady(listener: (ready: boolean) => void) {
    listeners.add(listener);
    listener(ready);
    return () => {
        listeners.delete(listener);
    };
}
