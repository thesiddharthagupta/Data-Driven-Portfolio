// index.js
// Entry point for the Digital Earth background
import { CONFIG } from './GlobeConfig.js';
import { generateNodes } from './GlobeNodes.js';
import { generateConnections, generatePackets } from './GlobeConnections.js';
import { GlobeCanvas } from './GlobeCanvas.js';
import { GlobeRenderer } from './GlobeRenderer.js';
import { MouseController } from './MouseController.js';
import { AnimationLoop } from './AnimationLoop.js';

export function initDigitalEarth() {
    // 1. Setup Canvas
    const globeCanvas = new GlobeCanvas('bg-container');
    const { width, height } = globeCanvas.getDimensions();
    
    // 2. Determine Node Count based on screen size (simple responsive logic)
    let nodeCount = CONFIG.BASE_NODE_COUNT_DESKTOP;
    if (width < 768) {
        nodeCount = CONFIG.BASE_NODE_COUNT_MOBILE;
    } else if (width < 1024) {
        nodeCount = CONFIG.BASE_NODE_COUNT_TABLET;
    }
    
    // 3. Generate Data
    const nodes = generateNodes(nodeCount);
    const connections = generateConnections(nodes);
    const packets = generatePackets(connections, CONFIG.PACKET_COUNT);
    
    // 4. Initialize Core Components
    const renderer = new GlobeRenderer(globeCanvas.getContext(), width, height);
    const mouseController = new MouseController(globeCanvas.getCanvas());
    const animationLoop = new AnimationLoop(renderer, mouseController, nodes, connections, packets);
    
    // 5. Handle Resizing
    globeCanvas.onResize = (newWidth, newHeight) => {
        renderer.resize(newWidth, newHeight);
    };
    
    // 6. Start Loop
    animationLoop.start();
    
    // Return cleanup function
    return () => {
        animationLoop.stop();
        mouseController.cleanup();
        globeCanvas.cleanup();
    };
}

// Auto-initialize if running directly in a browser environment
if (typeof window !== 'undefined') {
    // Small delay to ensure DOM is ready
    window.addEventListener('DOMContentLoaded', () => {
        initDigitalEarth();
    });
}
