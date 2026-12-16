// GlobeCanvas.js
// Canvas initialization and resize handling

export class GlobeCanvas {
    constructor(containerId) {
        this.container = document.getElementById(containerId) || document.body;
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { alpha: false }); // Optimize for no transparency on base
        
        this.canvas.style.position = 'fixed';
        this.canvas.style.top = '0';
        this.canvas.style.left = '0';
        this.canvas.style.width = '100vw';
        this.canvas.style.height = '100vh';
        this.canvas.style.zIndex = '-1';
        this.canvas.style.pointerEvents = 'none'; // Let mouse events pass through if needed, but we capture them globally
        
        this.container.appendChild(this.canvas);
        
        this.width = 0;
        this.height = 0;
        
        this.handleResize = this.handleResize.bind(this);
        window.addEventListener('resize', this.handleResize);
        
        this.handleResize();
    }
    
    handleResize() {
        const dpr = window.devicePixelRatio || 1;
        const rect = this.canvas.getBoundingClientRect();
        
        this.width = rect.width;
        this.height = rect.height;
        
        this.canvas.width = this.width * dpr;
        this.canvas.height = this.height * dpr;
        
        this.ctx.scale(dpr, dpr);
        
        if (this.onResize) {
            this.onResize(this.width, this.height);
        }
    }
    
    getCanvas() {
        return this.canvas;
    }
    
    getContext() {
        return this.ctx;
    }
    
    getDimensions() {
        return { width: this.width, height: this.height };
    }
    
    cleanup() {
        window.removeEventListener('resize', this.handleResize);
        if (this.canvas.parentNode) {
            this.canvas.parentNode.removeChild(this.canvas);
        }
    }
}
