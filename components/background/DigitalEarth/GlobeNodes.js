// GlobeNodes.js
// Generates nodes using Fibonacci Sphere and assigns continent types
import { CONFIG } from './GlobeConfig.js';
import { distance3D } from './GlobeMath.js';

// Rough centers of continents in spherical coordinates for visual approximation
const CONTINENTS = [
    { x: -0.4, y: 0.6, z: -0.6, radius: 150 }, // North America
    { x: -0.3, y: 0.2, z: -0.9, radius: 100 }, // South America
    { x: 0.2, y: 0.7, z: -0.2, radius: 90 },   // Europe
    { x: 0.3, y: 0.3, z: -0.5, radius: 120 },  // Africa
    { x: 0.7, y: 0.5, z: 0.2, radius: 180 },   // Asia
    { x: 0.8, y: -0.4, z: -0.1, radius: 80 },  // Australia
    { x: 0.0, y: -0.9, z: 0.0, radius: 140 }   // Antarctica
];

const isLand = (x, y, z) => {
    for (const continent of CONTINENTS) {
        // Map normalized continent centers to globe radius
        const cx = continent.x * CONFIG.GLOBE_RADIUS;
        const cy = continent.y * CONFIG.GLOBE_RADIUS;
        const cz = continent.z * CONFIG.GLOBE_RADIUS;
        
        if (distance3D({x, y, z}, {x: cx, y: cy, z: cz}) < continent.radius) {
            return true;
        }
    }
    return false;
};

export const generateNodes = (count) => {
    const nodes = [];
    const phi = Math.PI * (3 - Math.sqrt(5)); // Golden angle
    
    for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2; // y goes from 1 to -1
        const radiusAtY = Math.sqrt(1 - y * y); // radius at y
        const theta = phi * i; // golden angle increment
        
        const x = Math.cos(theta) * radiusAtY;
        const z = Math.sin(theta) * radiusAtY;
        
        // Scale to globe radius
        const px = x * CONFIG.GLOBE_RADIUS;
        const py = y * CONFIG.GLOBE_RADIUS;
        const pz = z * CONFIG.GLOBE_RADIUS;
        
        // Determine type based on continent proximity
        const type = isLand(px, py, pz) ? 'LAND' : 'OCEAN';
        
        nodes.push({
            id: i,
            baseX: px,
            baseY: py,
            baseZ: pz,
            currentX: px,
            currentY: py,
            currentZ: pz,
            type: type,
            color: type === 'LAND' ? CONFIG.LAND_COLOR : CONFIG.OCEAN_COLOR,
            pulseOffset: Math.random() * Math.PI * 2,
            pulseSpeed: CONFIG.PULSE_SPEED_MIN + Math.random() * (CONFIG.PULSE_SPEED_MAX - CONFIG.PULSE_SPEED_MIN)
        });
    }
    
    return nodes;
};
