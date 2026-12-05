/**
 * three@0.128.0, installed under the `three-r128` alias so it cannot shadow
 * the 0.170 build used by React Three Fiber. r128 ships no TypeScript types;
 * the Typing Cricket renderer is deliberately written against the untyped
 * namespace, exactly like the original global-`THREE` script.
 */
declare module "three-r128";
