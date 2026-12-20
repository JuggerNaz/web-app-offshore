import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { findClampBackMember } from './platform-3d-clamp';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const outward = v(0, 0, 1);
// Riser axis sits 0.75 outward of the face plane (z = 10), clamp at x = 2, y = -5
const clamp = v(2, -5, 10.75);

describe('findClampBackMember', () => {
    it('HM: horizontal member behind the clamp', () => {
        const r = findClampBackMember(clamp, outward, [
            { code: 'HM', start: [-5, -5, 10], end: [8, -5, 10], thickness: 0.4 },
        ]);
        expect(r).not.toBeNull();
        expect(r!.point.distanceTo(v(2, -5, 10))).toBeLessThan(1e-6);
        expect(r!.direction.dot(v(1, 0, 0))).toBeCloseTo(1, 6);
        expect(r!.radius).toBeCloseTo(0.2, 6);
    });

    it('VD: diagonal gives point at clamp elevation on its axis', () => {
        // diagonal from (0,-10,10) to (4,0,10): at y=-5 -> x=2
        const r = findClampBackMember(clamp, outward, [
            { code: 'VD', start: [0, -10, 10], end: [4, 0, 10], thickness: 0.3 },
        ]);
        expect(r).not.toBeNull();
        expect(r!.point.distanceTo(v(2, -5, 10))).toBeLessThan(1e-6);
        expect(Math.abs(r!.direction.y)).toBeGreaterThan(0.5);
    });

    it('VM: vertical member', () => {
        const r = findClampBackMember(clamp, outward, [
            { code: 'VM', start: [2, -12, 10], end: [2, 0, 10], thickness: 0.3 },
        ]);
        expect(r!.point.distanceTo(v(2, -5, 10))).toBeLessThan(1e-6);
    });

    it('picks the member directly behind when two are close', () => {
        const r = findClampBackMember(clamp, outward, [
            { code: 'VM', start: [3.0, -12, 10], end: [3.0, 0, 10], thickness: 0.3 },
            { code: 'VM', start: [2.1, -12, 10], end: [2.1, 0, 10], thickness: 0.3 },
        ]);
        expect(r!.index).toBe(1);
    });

    it('snaps to member end when clamp elevation is outside its span', () => {
        const r = findClampBackMember(clamp, outward, [
            { code: 'VD', start: [1, -4, 10], end: [3, 2, 10], thickness: 0.3 },
        ]);
        expect(r).not.toBeNull();
        expect(r!.point.y).toBeCloseTo(-4, 6);
    });

    it('ignores non-clampable codes, members in front, and members along the rod', () => {
        expect(findClampBackMember(clamp, outward, [{ code: 'LG', start: [2, -9, 10], end: [2, 0, 10] }])).toBeNull();
        expect(findClampBackMember(clamp, outward, [{ code: 'HM', start: [-5, -5, 12], end: [8, -5, 12] }])).toBeNull();
        expect(findClampBackMember(clamp, outward, [{ code: 'HM', start: [2, -5, 8], end: [2, -5, 14] }])).toBeNull();
    });
});
