// GlobeRenderer.js
// Handles all canvas rendering operations
import { CONFIG } from './GlobeConfig.js';
import { project } from './Projection.js';
import { distance2D } from './GlobeMath.js';

export class GlobeRenderer {
    constructor(canvasContext, width, height) {
        this.ctx = canvasContext;
        this.width = width;
        this.height = height;
    }
    
    resize(width, height) {
        this.width = width;
        this.height = height;
    }
    
    clear() {
        this.ctx.fillStyle = CONFIG.BACKGROUND_COLOR;
        this.ctx.fillRect(0, 0, this.width, this.height);
    }
    
    drawAtmosphere() {
        const cx = this.width / 2;
        const cy = this.height / 2;
        
        // Approximate radius in 2D space based on FOV and Camera Z
        const projectedRadius = (CONFIG.GLOBE_RADIUS * CONFIG.FOV) / CONFIG.CAMERA_Z;
        
        const gradient = this.ctx.createRadialGradient(
            cx, cy, projectedRadius * 0.8,
            cx, cy, projectedRadius * 1.5
        );
        
        gradient.addColorStop(0, CONFIG.ATMOSPHERE_COLOR);
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        
        this.ctx.fillStyle = gradient;
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, projectedRadius * 1.5, 0, Math.PI * 2);
        this.ctx.fill();
    }
    
    render(nodes, connections, packets, mousePos) {
        this.clear();
        this.drawAtmosphere();
        
        const projectedNodes = [];
        
        // Project all nodes first
        for (let i = 0; i < nodes.length; i++) {
            const node = nodes[i];
            const proj = project(node.currentX, node.currentY, node.currentZ, this.width, this.height);
            
            if (proj) {
                // Add pulse effect
                const pulse = Math.sin(node.pulseOffset) * 0.5 + 0.5;
                proj.size += pulse * 0.5;
                
                // Mouse interaction
                const distToMouse = distance2D(proj.x, proj.y, mousePos.x, mousePos.y);
                if (distToMouse < CONFIG.MOUSE_HOVER_RADIUS && proj.isFront) {
                    const hoverIntensity = 1 - (distToMouse / CONFIG.MOUSE_HOVER_RADIUS);
                    proj.size += hoverIntensity * 2;
                    proj.opacity = Math.min(1, proj.opacity + hoverIntensity * 0.5);
                    proj.isHovered = true;
                    proj.hoverIntensity = hoverIntensity;
                } else {
                    proj.isHovered = false;
                }
                
                projectedNodes.push({ node, proj, index: i });
            }
        }
        
        // Sort by Z index for proper rendering order (back to front)
        projectedNodes.sort((a, b) => b.node.currentZ - a.node.currentZ);
        
        // Map of index to projected node for quick lookup when drawing connections
        const projMap = new Map();
        for (const pn of projectedNodes) {
            projMap.set(pn.index, pn.proj);
        }
        
        // Draw connections
        this.ctx.lineWidth = 0.5;
        for (let i = 0; i < connections.length; i++) {
            const conn = connections[i];
            const pA = projMap.get(conn.a);
            const pB = projMap.get(conn.b);
            
            if (pA && pB) {
                // Average opacity for connection
                const opacity = (pA.opacity + pB.opacity) * 0.5 * 0.3; // Make connections subtle
                
                this.ctx.strokeStyle = `rgba(255, 255, 255, ${opacity})`;
                this.ctx.beginPath();
                this.ctx.moveTo(pA.x, pA.y);
                this.ctx.lineTo(pB.x, pB.y);
                this.ctx.stroke();
            }
        }
        
        // Draw Packets (Data flow)
        for (let i = 0; i < packets.length; i++) {
            const packet = packets[i];
            const conn = connections[packet.connectionIndex];
            if (!conn) continue;
            
            const pA = projMap.get(conn.a);
            const pB = projMap.get(conn.b);
            
            if (pA && pB && (pA.isFront || pB.isFront)) {
                const x = pA.x + (pB.x - pA.x) * packet.progress;
                const y = pA.y + (pB.y - pA.y) * packet.progress;
                const opacity = (pA.opacity + (pB.opacity - pA.opacity) * packet.progress) * 1.5;
                
                this.ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(1, opacity)})`;
                this.ctx.beginPath();
                this.ctx.arc(x, y, 1.5, 0, Math.PI * 2);
                this.ctx.fill();
            }
        }
        
        // Draw nodes
        for (let i = 0; i < projectedNodes.length; i++) {
            const { node, proj } = projectedNodes[i];
            
            this.ctx.fillStyle = node.color;
            this.ctx.globalAlpha = proj.opacity;
            
            this.ctx.beginPath();
            this.ctx.arc(proj.x, proj.y, proj.size, 0, Math.PI * 2);
            this.ctx.fill();
            
            // Draw glow if hovered
            if (proj.isHovered) {
                this.ctx.fillStyle = CONFIG.GLOW_COLOR;
                this.ctx.globalAlpha = proj.opacity * proj.hoverIntensity * 0.8;
                this.ctx.beginPath();
                this.ctx.arc(proj.x, proj.y, proj.size * 3, 0, Math.PI * 2);
                this.ctx.fill();
            }
            
            // Reset alpha
            this.ctx.globalAlpha = 1.0;
        }
    }
}
