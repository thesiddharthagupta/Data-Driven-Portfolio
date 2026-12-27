// AnimationLoop.js
// Manages requestAnimationFrame and updates state

import { CONFIG } from './GlobeConfig.js';
import { rotateY, rotateX } from './GlobeMath.js';

export class AnimationLoop {
    constructor(renderer, mouseController, nodes, connections, packets) {
        this.renderer = renderer;
        this.mouseController = mouseController;
        this.nodes = nodes;
        this.connections = connections;
        this.packets = packets;
        
        this.isRunning = false;
        this.currentRotationY = 0;
        this.currentRotationX = 0;
        
        this.loop = this.loop.bind(this);
    }
    
    start() {
        if (!this.isRunning) {
            this.isRunning = true;
            requestAnimationFrame(this.loop);
        }
    }
    
    stop() {
        this.isRunning = false;
    }
    
    update() {
        const mouseDeltas = this.mouseController.getRotationDeltas();
        
        // Base rotation + mouse rotation
        const rotY = CONFIG.ROTATION_SPEED_Y + (mouseDeltas.y * CONFIG.MOUSE_SENSITIVITY);
        const rotX = CONFIG.ROTATION_SPEED_X + (mouseDeltas.x * CONFIG.MOUSE_SENSITIVITY);
        
        this.currentRotationY += rotY;
        this.currentRotationX += rotX;
        
        // Update nodes
        for (let i = 0; i < this.nodes.length; i++) {
            const node = this.nodes[i];
            
            // Rotate around X then Y
            let pos = rotateX(node.baseX, node.baseY, node.baseZ, this.currentRotationX);
            pos = rotateY(pos.x, pos.y, pos.z, this.currentRotationY);
            
            node.currentX = pos.x;
            node.currentY = pos.y;
            node.currentZ = pos.z;
            
            // Update pulse
            node.pulseOffset += node.pulseSpeed;
        }
        
        // Update packets
        for (let i = 0; i < this.packets.length; i++) {
            const packet = this.packets[i];
            packet.progress += packet.speed * packet.direction;
            
            if (packet.progress >= 1 || packet.progress <= 0) {
                // Assign to a new random connection
                packet.connectionIndex = Math.floor(Math.random() * this.connections.length);
                packet.progress = Math.random() > 0.5 ? 0 : 1;
                packet.direction = packet.progress === 0 ? 1 : -1;
            }
        }
    }
    
    loop() {
        if (!this.isRunning) return;
        
        this.update();
        
        this.renderer.render(
            this.nodes, 
            this.connections, 
            this.packets, 
            this.mouseController.getMousePos()
        );
        
        requestAnimationFrame(this.loop);
    }
}
