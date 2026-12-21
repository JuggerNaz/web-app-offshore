import * as THREE from 'three';

export interface RiserClampOptions {
    outerRadius?: number;
    height?: number;
    flangeWidth?: number;
    flangeThickness?: number;
    color?: string | number;
    isSelected?: boolean;
    isHovered?: boolean;
    rodLength?: number;
    /**
     * Optional back-clamp target in the clamp group's local frame (local Y = riser axis, local +Z = outward).
     * When given, the back clamp is centred on `center`, its bore follows `axis`, and the rod connects
     * the front clamp to it. Otherwise the legacy horizontal back clamp is built.
     */
    backClamp?: { center: [number, number, number]; axis: [number, number, number]; radius: number };
}

export class RiserClamp extends THREE.Group {
    constructor(options: RiserClampOptions = {}) {
        super();
        this.name = 'RiserClamp';

        const outerRadius = options.outerRadius ?? 0.25;
        const height = options.height ?? 0.6;
        const flangeWidth = options.flangeWidth ?? 0.15;
        const flangeThickness = options.flangeThickness ?? 0.04;
        const rodLength = options.rodLength ?? 0.85;

        let baseColorHex = options.color ?? '#facc15'; // Safety Yellow
        if (options.isSelected) {
            baseColorHex = '#f97316';
        } else if (options.isHovered) {
            baseColorHex = '#fef08a';
        }

        const bodyMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(baseColorHex),
            metalness: 0.5,
            roughness: 0.3,
            emissive: options.isSelected ? new THREE.Color('#ea580c') : options.isHovered ? new THREE.Color('#eab308') : new THREE.Color('#000000'),
            emissiveIntensity: options.isSelected ? 0.7 : options.isHovered ? 0.3 : 0,
            side: THREE.DoubleSide
        });

        const darkMaterial = new THREE.MeshStandardMaterial({
            color: options.isSelected ? new THREE.Color('#ea580c') : new THREE.Color('#1e293b'),
            metalness: 0.8,
            roughness: 0.2,
        });

        // Helper function to create a single clamp assembly
        const createClampAssembly = (outerRadius: number) => {
            const clampGroup = new THREE.Group();

            // 1. Central Sleeve (Full cylinder)
            const sleeveGeom = new THREE.CylinderGeometry(outerRadius, outerRadius, height, 32);
            const sleeveMesh = new THREE.Mesh(sleeveGeom, bodyMaterial);
            clampGroup.add(sleeveMesh);

            // 2. Stiffener Ribs (Top and Bottom rings)
            const ribThickness = 0.03;
            const ribProtrusion = 0.04;
            const ribGeom = new THREE.CylinderGeometry(outerRadius + ribProtrusion, outerRadius + ribProtrusion, ribThickness, 32);
            
            const topRib = new THREE.Mesh(ribGeom, bodyMaterial);
            topRib.position.set(0, height / 2 - 0.08, 0);
            clampGroup.add(topRib);

            const botRib = new THREE.Mesh(ribGeom, bodyMaterial);
            botRib.position.set(0, -height / 2 + 0.08, 0);
            clampGroup.add(botRib);

            const midRib = new THREE.Mesh(ribGeom, bodyMaterial);
            midRib.position.set(0, 0, 0);
            clampGroup.add(midRib);

            // 3. Side Bolting Flanges (Left and Right)
            // Flanges protrude out along the X axis
            const flangeGeom = new THREE.BoxGeometry(flangeWidth, height * 0.9, flangeThickness * 2 + 0.02); // x, y, z
            
            const rightFlange = new THREE.Mesh(flangeGeom, bodyMaterial);
            rightFlange.position.set(outerRadius + flangeWidth / 2 - 0.02, 0, 0);
            clampGroup.add(rightFlange);

            const leftFlange = new THREE.Mesh(flangeGeom, bodyMaterial);
            leftFlange.position.set(-(outerRadius + flangeWidth / 2 - 0.02), 0, 0);
            clampGroup.add(leftFlange);

            // 4. Bolts (passing through the flanges along Z axis)
            const boltRadius = 0.015;
            const boltLength = flangeThickness * 2 + 0.1;
            const boltGeom = new THREE.CylinderGeometry(boltRadius, boltRadius, boltLength, 12);
            // Rotate bolt to align with Z axis
            boltGeom.rotateX(Math.PI / 2);

            const boltPositionsY = [height * 0.3, 0, -height * 0.3];
            const boltOffsetX = outerRadius + flangeWidth * 0.5;

            boltPositionsY.forEach(y => {
                // Right flange bolts
                const rightBolt = new THREE.Mesh(boltGeom, darkMaterial);
                rightBolt.position.set(boltOffsetX, y, 0);
                clampGroup.add(rightBolt);

                // Left flange bolts
                const leftBolt = new THREE.Mesh(boltGeom, darkMaterial);
                leftBolt.position.set(-boltOffsetX, y, 0);
                clampGroup.add(leftBolt);
            });

            return clampGroup;
        };

        // A. Front Clamp (Vertical)
        const frontClamp = createClampAssembly(outerRadius);
        this.add(frontClamp);

        const rodRadius = 0.085;
        const target = options.backClamp;

        if (target) {
            // ---- Back clamp wraps the real member behind the riser ----
            const centre = new THREE.Vector3(...target.center);
            const axis = new THREE.Vector3(...target.axis);
            const backRadius = Math.max(target.radius, 0.03);
            const dist = centre.length();

            if (axis.lengthSq() > 1e-9 && dist > 1e-6) {
                axis.normalize();
                const u = centre.clone().divideScalar(dist); // front clamp -> back clamp direction

                // Basis: Y' = member axis (bore), Z' = outward (bolt direction) made perpendicular to the bore
                let zAxis = new THREE.Vector3(0, 0, 1).sub(axis.clone().multiplyScalar(axis.z));
                if (zAxis.lengthSq() < 0.04) {
                    zAxis = u.clone().negate().sub(axis.clone().multiplyScalar(-u.dot(axis)));
                }
                zAxis.normalize();
                const xAxis = new THREE.Vector3().crossVectors(axis, zAxis).normalize();

                const backClamp = createClampAssembly(backRadius + 0.06);
                backClamp.position.copy(centre);
                backClamp.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, axis, zAxis));
                this.add(backClamp);

                // Rod: from front clamp surface to back clamp surface along the line between the centres
                const rodLen = Math.max(dist - outerRadius - (backRadius + 0.06), 0.02);
                const rodGeom = new THREE.CylinderGeometry(rodRadius, rodRadius, rodLen, 32);
                const rodMesh = new THREE.Mesh(rodGeom, bodyMaterial);
                rodMesh.position.copy(u.clone().multiplyScalar(outerRadius + rodLen / 2));
                rodMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), u);
                this.add(rodMesh);
                return;
            }
        }

        // ---- Legacy fallback: horizontal back clamp at a fixed distance ----
        const rodGeom = new THREE.CylinderGeometry(rodRadius, rodRadius, rodLength, 32);
        rodGeom.rotateX(Math.PI / 2); // Align with Z axis
        const rodMesh = new THREE.Mesh(rodGeom, bodyMaterial);
        rodMesh.position.set(0, 0, -(outerRadius + rodLength / 2));
        this.add(rodMesh);

        const backClamp = createClampAssembly(outerRadius);
        backClamp.position.set(0, 0, -(outerRadius + rodLength + outerRadius));
        // Rotate 90 degrees around Z so it clamps a horizontal member (along X axis)
        backClamp.rotation.z = Math.PI / 2;
        this.add(backClamp);
    }
}
