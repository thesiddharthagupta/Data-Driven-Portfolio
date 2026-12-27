// GlobeConnections.js
// Precomputes static connections between nodes
import { CONFIG } from './GlobeConfig.js';
import { distance3D } from './GlobeMath.js';

export const generateConnections = (nodes) => {
    const connections = [];
    const numNodes = nodes.length;
    
    for (let i = 0; i < numNodes; i++) {
        const nodeA = nodes[i];
        
        // Only connect to nodes with higher index to avoid duplicate connections
        for (let j = i + 1; j < numNodes; j++) {
            const nodeB = nodes[j];
            
            const dist = distance3D(
                {x: nodeA.baseX, y: nodeA.baseY, z: nodeA.baseZ},
                {x: nodeB.baseX, y: nodeB.baseY, z: nodeB.baseZ}
            );
            
            if (dist < CONFIG.MAX_CONNECTION_DISTANCE) {
                connections.push({
                    a: i, // Index of node A
                    b: j  // Index of node B
                });
            }
        }
    }
    
    return connections;
};

export const generatePackets = (connections, numPackets) => {
    const packets = [];
    if (connections.length === 0) return packets;
    
    for (let i = 0; i < numPackets; i++) {
        const connIndex = Math.floor(Math.random() * connections.length);
        packets.push({
            connectionIndex: connIndex,
            progress: Math.random(),
            direction: Math.random() > 0.5 ? 1 : -1,
            speed: CONFIG.PACKET_SPEED * (0.8 + Math.random() * 0.4)
        });
    }
    
    return packets;
};
