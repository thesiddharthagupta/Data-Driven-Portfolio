// MouseController.js
// Handles mouse interaction, tracking position for hover effects and globe rotation

export class MouseController {
    constructor(canvas) {
        this.canvas = canvas;
        this.x = -1000; // Off-screen initially
        this.y = -1000;
        this.targetRotationX = 0;
        this.targetRotationY = 0;
        
        this.handleMouseMove = this.handleMouseMove.bind(this);
        this.handleMouseLeave = this.handleMouseLeave.bind(this);
        
        this.init();
    }
    
    init() {
        window.addEventListener('mousemove', this.handleMouseMove);
        document.body.addEventListener('mouseleave', this.handleMouseLeave);
    }
    
    handleMouseMove(e) {
        const rect = this.canvas.getBoundingClientRect();
        this.x = e.clientX - rect.left;
        this.y = e.clientY - rect.top;
        
        // Calculate target rotation based on mouse position relative to center
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        
        // Normalized -1 to 1
        const normX = (this.x - centerX) / centerX;
        const normY = (this.y - centerY) / centerY;
        
        this.targetRotationY = normX;
        this.targetRotationX = normY;
    }
    
    handleMouseLeave() {
        this.x = -1000;
        this.y = -1000;
        this.targetRotationX = 0;
        this.targetRotationY = 0;
    }
    
    getMousePos() {
        return { x: this.x, y: this.y };
    }
    
    getRotationDeltas() {
        return {
            x: this.targetRotationX,
            y: this.targetRotationY
        };
    }
    
    cleanup() {
        window.removeEventListener('mousemove', this.handleMouseMove);
        document.body.removeEventListener('mouseleave', this.handleMouseLeave);
    }
}
