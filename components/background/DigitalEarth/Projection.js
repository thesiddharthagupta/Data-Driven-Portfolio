// Projection.js
// Handles projecting 3D coordinates to 2D canvas coordinates
import { CONFIG } from './GlobeConfig.js';

export const project = (x, y, z, width, height) => {
    // Offset by camera distance
    const zOffset = z + CONFIG.CAMERA_Z;
    
    // Prevent division by zero or negative perspective
    if (zOffset <= 0) return null;
    
    const scale = CONFIG.FOV / zOffset;
    
    // Project to 2D
    const px = (x * scale) + (width / 2);
    const py = (y * scale) + (height / 2);
    
    // Calculate lighting/opacity based on Z position
    // Z ranges from -GLOBE_RADIUS (front) to +GLOBE_RADIUS (back)
    const zNormalized = (z + CONFIG.GLOBE_RADIUS) / (2 * CONFIG.GLOBE_RADIUS); // 0 (front) to 1 (back)
    
    // Scale opacity: Closer is brighter (1.0), farther is dimmer (MIN_OPACITY)
    const opacity = CONFIG.MAX_OPACITY - zNormalized * (CONFIG.MAX_OPACITY - CONFIG.MIN_OPACITY);
    
    // Node size based on perspective
    const size = CONFIG.NODE_BASE_SIZE * scale;
    
    return {
        x: px,
        y: py,
        scale: scale,
        opacity: Math.max(0, Math.min(1, opacity)),
        size: Math.max(0.5, size),
        isFront: z < 0 // true if node is on the front hemisphere
    };
};
