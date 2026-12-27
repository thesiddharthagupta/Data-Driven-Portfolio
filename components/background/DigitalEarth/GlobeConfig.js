// GlobeConfig.js
// Centralized configuration for the Digital Earth Globe

export const CONFIG = {
    // Canvas & Context
    BACKGROUND_COLOR: '#030712', // Almost black
    
    // Nodes
    BASE_NODE_COUNT_DESKTOP: 1200,
    BASE_NODE_COUNT_TABLET: 700,
    BASE_NODE_COUNT_MOBILE: 350,
    
    // Colors (RGBA/Hex)
    OCEAN_COLOR: '#3B82F6', // Blue
    LAND_COLOR: '#10B981', // Green
    CONNECTION_COLOR: 'rgba(255, 255, 255, 0.12)',
    ATMOSPHERE_COLOR: 'rgba(59, 130, 246, 0.25)',
    GLOW_COLOR: 'rgba(34, 211, 238, 0.8)', // Soft cyan
    
    // Rotation & Physics
    ROTATION_SPEED_Y: 0.001, // Base Y-axis rotation per frame
    ROTATION_SPEED_X: 0.0002, // Base X-axis rotation per frame
    GLOBE_RADIUS: 300,
    
    // Connections
    MAX_CONNECTION_DISTANCE: 45, // Only connect nodes within this 3D distance
    
    // Perspective & Rendering
    CAMERA_Z: 800, // Distance from camera to center of globe
    FOV: 400, // Field of view multiplier
    MIN_OPACITY: 0.1, // Opacity of nodes at the back
    MAX_OPACITY: 1.0, // Opacity of nodes at the front
    NODE_BASE_SIZE: 1.5,
    
    // Mouse Interaction
    MOUSE_SENSITIVITY: 0.00005, // How much mouse affects rotation
    MOUSE_HOVER_RADIUS: 100, // 2D distance for cursor proximity effects
    
    // Animation
    PULSE_SPEED_MIN: 0.01,
    PULSE_SPEED_MAX: 0.05,
    PACKET_SPEED: 0.02, // Speed of packets moving along connections
    PACKET_COUNT: 40 // Number of active packets
};
