const DiskSimulator = {
    canvas: null,
    ctx: null,
    gridSize: 20, // 20x20 = 400 clusters
    blocks: [],   // Array of states for each block: 0=empty, 1=data, 2=writing, 3=verifying, 4=cleaned, 5=bad
    badSectors: new Set(),
    writeHead: { x: 0, y: 0, targetX: 0, targetY: 0 },
    isPlaying: false,
    speed: 7200, // RPM, affects ticks
    currentBlockIndex: 0,
    currentPass: 1,
    totalPasses: 1,
    algoType: 'zero',
    animationId: null,
    lastTickTime: 0,
    stats: {
        wiped: 0,
        total: 400,
        speed: 0,
        bad: 0
    },

    init: function() {
        this.canvas = document.getElementById('diskCanvas');
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext('2d');
        
        // Add click listener for bad sector injection
        this.canvas.addEventListener('click', (e) => this.handleCanvasClick(e));
        
        this.resetDisk();
        this.draw();
    },

    resetDisk: function() {
        this.stop();
        this.blocks = [];
        this.badSectors.clear();
        this.currentBlockIndex = 0;
        this.currentPass = 1;
        this.stats.wiped = 0;
        this.stats.bad = 0;
        this.writeHead = { x: 0, y: 0, targetX: 0, targetY: 0 };
        
        // Populate grid: 70% dirty data, 30% empty
        for (let i = 0; i < this.gridSize * this.gridSize; i++) {
            // Leave a couple of spaces empty, rest has data
            if (Math.random() < 0.7) {
                this.blocks.push(1); // Data
            } else {
                this.blocks.push(0); // Empty
            }
        }
        
        this.updateStatsUI();
        this.log('Drive state initialized. Platter contains dirty clusters.', 'success');
        this.draw();
    },

    injectBadSectorAt: function(idx) {
        if (idx < 0 || idx >= this.blocks.length) return;
        this.blocks[idx] = 5; // Bad Sector state
        this.badSectors.add(idx);
        this.stats.bad = this.badSectors.size;
        this.updateStatsUI();
        this.log(`Bad sector injected at Cluster #${idx}. Relocating allocation table block.`, 'danger');
        this.draw();
    },

    handleCanvasClick: function(e) {
        const rect = this.canvas.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;
        
        // Calculate block clicked
        const canvasSize = this.canvas.width;
        const padding = 15;
        const availableSize = canvasSize - (padding * 2);
        const cellSize = availableSize / this.gridSize;
        
        const cellX = Math.floor((clickX - padding) / cellSize);
        const cellY = Math.floor((clickY - padding) / cellSize);
        
        if (cellX >= 0 && cellX < this.gridSize && cellY >= 0 && cellY < this.gridSize) {
            const idx = cellY * this.gridSize + cellX;
            this.injectBadSectorAt(idx);
        }
    },

    injectRandomBadSector: function() {
        // Pick a random block that isn't already a bad sector
        let attempts = 0;
        while (attempts < 100) {
            const idx = Math.floor(Math.random() * (this.gridSize * this.gridSize));
            if (!this.badSectors.has(idx)) {
                this.injectBadSectorAt(idx);
                break;
            }
            attempts++;
        }
    },

    start: function(algo, passes) {
        if (this.isPlaying) return;
        
        // If finished, reset first
        const hasDirty = this.blocks.some(b => b === 1 || b === 2 || b === 3);
        if (!hasDirty) {
            this.resetDisk();
        }

        this.isPlaying = true;
        this.algoType = algo;
        this.totalPasses = passes;
        this.currentBlockIndex = 0;
        this.currentPass = 1;
        
        document.getElementById('btnSimStart').innerHTML = '<i class="fa-solid fa-pause"></i> Pause Disk Scrub';
        document.getElementById('simDriveStatus').innerText = 'Sanitizing...';
        document.getElementById('simDriveStatus').style.color = 'var(--color-warning)';
        
        this.log(`Starting disk scrubbing cycle. Standard: ${algo.toUpperCase()} (${passes} Passes).`, 'warning');
        
        this.lastTickTime = performance.now();
        this.tick();
    },

    stop: function() {
        this.isPlaying = false;
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        const startBtn = document.getElementById('btnSimStart');
        if (startBtn) {
            startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Run Disk Scrub';
        }
        
        const status = document.getElementById('simDriveStatus');
        if (status) {
            const hasDirty = this.blocks.some(b => b === 1 || b === 2 || b === 3);
            if (hasDirty) {
                status.innerText = 'Dirty (Sanitization Paused)';
                status.style.color = 'var(--color-warning)';
            } else {
                status.innerText = 'Sanitized (Secure)';
                status.style.color = 'var(--color-success)';
            }
        }
    },

    tick: function() {
        if (!this.isPlaying) return;

        const now = performance.now();
        // Speed slider details (RPM). Higher RPM -> faster updates.
        // Let's say: 1200 RPM = 1 block/tick, 7200 RPM = 6 blocks/tick, 15000 RPM = 15 blocks/tick.
        const blocksPerTick = Math.ceil(this.speed / 1200);
        
        // Time diff
        const dt = (now - this.lastTickTime) / 1000;
        
        // Control performance tick speed (aim for ~30hz visual updates)
        if (dt > 0.03) {
            this.lastTickTime = now;
            
            for (let i = 0; i < blocksPerTick; i++) {
                if (!this.isPlaying) break;
                this.stepSimulator();
            }
            this.draw();
            this.updateStatsUI();
        }
        
        if (this.isPlaying) {
            this.animationId = requestAnimationFrame(() => this.tick());
        }
    },

    stepSimulator: function() {
        // Skip bad sectors
        while (this.currentBlockIndex < this.blocks.length && this.badSectors.has(this.currentBlockIndex)) {
            this.currentBlockIndex++;
        }

        // Check if current pass is complete
        if (this.currentBlockIndex >= this.blocks.length) {
            if (this.currentPass < this.totalPasses) {
                this.currentPass++;
                this.currentBlockIndex = 0;
                this.log(`Completed Pass ${this.currentPass - 1}/${this.totalPasses}. Initiating Pass ${this.currentPass}...`, 'info');
                return;
            } else {
                // All passes completed
                this.stop();
                this.log(`Drive Sanitization Complete! Verified 0 readable sectors remaining. Code: Clean.`, 'success');
                // Ensure all blocks are clean
                for (let i = 0; i < this.blocks.length; i++) {
                    if (!this.badSectors.has(i)) {
                        this.blocks[i] = 4; // Cleaned
                    }
                }
                this.draw();
                this.updateStatsUI();
                return;
            }
        }

        const idx = this.currentBlockIndex;
        const currentState = this.blocks[idx];

        // Animate the write head position
        const targetY = Math.floor(idx / this.gridSize);
        const targetX = idx % this.gridSize;
        this.writeHead.targetX = targetX;
        this.writeHead.targetY = targetY;

        // Visual simulation steps for current block
        // States: 0=empty, 1=data, 2=writing, 3=verifying, 4=cleaned
        if (currentState === 1 || currentState === 0) {
            // Write action
            this.blocks[idx] = 2; // Writing Overwrite
        } else if (currentState === 2) {
            // Verify action
            this.blocks[idx] = 3; // Verifying
        } else if (currentState === 3) {
            // Done with block for this pass
            if (this.currentPass === this.totalPasses) {
                this.blocks[idx] = 4; // Permanent Cleaned (Green)
            } else {
                this.blocks[idx] = 1; // Mark as dirty/temp-data for the next pass
            }
            this.currentBlockIndex++;
        } else if (currentState === 4) {
            // Already clean (could happen if resetting was partial)
            this.currentBlockIndex++;
        }
    },

    updateStatsUI: function() {
        const cleanCount = this.blocks.filter(b => b === 4).length;
        const totalWritable = this.blocks.length - this.badSectors.size;
        
        document.getElementById('simWipedBlocks').innerText = `${cleanCount} / ${this.blocks.length}`;
        document.getElementById('simBadSectors').innerText = this.badSectors.size;
        
        // Speed simulated in MB/s (RPM/100 * factor)
        const speedVal = this.isPlaying ? Math.round((this.speed / 100) * (1.5 + Math.random() * 0.2)) : 0;
        document.getElementById('simWriteSpeed').innerText = `${speedVal} MB/s`;
    },

    draw: function() {
        const w = this.canvas.width;
        const h = this.canvas.height;
        this.ctx.clearRect(0, 0, w, h);
        
        const padding = 15;
        const availableWidth = w - (padding * 2);
        const cellSize = availableWidth / this.gridSize;

        // Draw Disk Platter circular boundary (dark glow background)
        const cx = w / 2;
        const cy = h / 2;
        const r = w / 2 - 5;
        
        this.ctx.beginPath();
        this.ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        this.ctx.fillStyle = 'rgba(4, 6, 11, 0.6)';
        this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        this.ctx.lineWidth = 2;
        this.ctx.fill();
        this.ctx.stroke();

        // Draw Grid Cells
        for (let y = 0; y < this.gridSize; y++) {
            for (let x = 0; x < this.gridSize; x++) {
                const idx = y * this.gridSize + x;
                const state = this.blocks[idx];
                
                const posX = padding + (x * cellSize);
                const posY = padding + (y * cellSize);
                const size = cellSize - 2.5; // spacing

                // Select color based on state
                let fillColor = 'rgba(39, 39, 42, 0.3)'; // Empty 0
                let strokeColor = 'rgba(255, 255, 255, 0.05)';
                let glowColor = '';

                switch (state) {
                    case 1: // Sensitive Data
                        fillColor = '#ef4444';
                        strokeColor = '#f87171';
                        glowColor = 'rgba(239, 68, 68, 0.3)';
                        break;
                    case 2: // Writing Overwrite
                        fillColor = '#ff7b00';
                        strokeColor = '#fb923c';
                        glowColor = 'rgba(255, 123, 0, 0.5)';
                        break;
                    case 3: // Verifying
                        fillColor = '#3b82f6';
                        strokeColor = '#60a5fa';
                        glowColor = 'rgba(59, 130, 246, 0.4)';
                        break;
                    case 4: // Sanitized
                        fillColor = '#10b981';
                        strokeColor = '#34d399';
                        glowColor = 'rgba(16, 185, 129, 0.3)';
                        break;
                    case 5: // Bad Sector
                        fillColor = '#7f1d1d';
                        strokeColor = '#b91c1c';
                        break;
                }

                // Draw cell rounded rect
                this.drawRoundedRect(posX, posY, size, size, 3, fillColor, strokeColor);

                // Add nice inner details for bad sectors
                if (state === 5) {
                    this.ctx.strokeStyle = '#f87171';
                    this.ctx.lineWidth = 1;
                    this.ctx.beginPath();
                    this.ctx.moveTo(posX + 3, posY + 3);
                    this.ctx.lineTo(posX + size - 3, posY + size - 3);
                    this.ctx.moveTo(posX + size - 3, posY + 3);
                    this.ctx.lineTo(posX + 3, posY + size - 3);
                    this.ctx.stroke();
                }

                // Neon glow effect on active cells
                if (glowColor && this.isPlaying) {
                    this.ctx.shadowColor = glowColor;
                    this.ctx.shadowBlur = 5;
                    this.ctx.strokeStyle = strokeColor;
                    this.ctx.lineWidth = 1;
                    this.ctx.strokeRect(posX, posY, size, size);
                    this.ctx.shadowBlur = 0; // reset
                }
            }
        }

        // Draw Write Head Arm
        if (this.isPlaying) {
            // Smooth write head movement
            const headX = padding + (this.writeHead.targetX * cellSize) + (cellSize / 2);
            const headY = padding + (this.writeHead.targetY * cellSize) + (cellSize / 2);
            
            this.writeHead.x += (headX - this.writeHead.x) * 0.4;
            this.writeHead.y += (headY - this.writeHead.y) * 0.4;

            // Disk center spindle
            this.ctx.beginPath();
            this.ctx.arc(cx, cy, 14, 0, 2 * Math.PI);
            this.ctx.fillStyle = '#1e293b';
            this.ctx.strokeStyle = 'var(--color-primary)';
            this.ctx.lineWidth = 2;
            this.ctx.fill();
            this.ctx.stroke();

            // Head Arm Line
            this.ctx.beginPath();
            this.ctx.moveTo(cx, cy);
            this.ctx.lineTo(this.writeHead.x, this.writeHead.y);
            this.ctx.strokeStyle = 'rgba(13, 242, 201, 0.4)';
            this.ctx.lineWidth = 3;
            this.ctx.stroke();

            // Read/Write Head tip (crosshair)
            this.ctx.beginPath();
            this.ctx.arc(this.writeHead.x, this.writeHead.y, 6, 0, 2 * Math.PI);
            this.ctx.fillStyle = '#060913';
            this.ctx.strokeStyle = 'var(--color-primary)';
            this.ctx.lineWidth = 2;
            this.ctx.fill();
            this.ctx.stroke();

            // Tiny flashing green/red head LED
            this.ctx.beginPath();
            this.ctx.arc(this.writeHead.x, this.writeHead.y, 2, 0, 2 * Math.PI);
            this.ctx.fillStyle = (Math.floor(Date.now() / 150) % 2 === 0) ? '#0df2c9' : '#ff7b00';
            this.ctx.fill();
        }
    },

    drawRoundedRect: function(x, y, width, height, radius, fillColor, strokeColor) {
        this.ctx.fillStyle = fillColor;
        this.ctx.strokeStyle = strokeColor;
        this.ctx.lineWidth = 1;
        this.ctx.beginPath();
        this.ctx.moveTo(x + radius, y);
        this.ctx.lineTo(x + width - radius, y);
        this.ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        this.ctx.lineTo(x + width, y + height - radius);
        this.ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        this.ctx.lineTo(x + radius, y + height - radius);
        this.ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        this.ctx.lineTo(x, y + radius);
        this.ctx.quadraticCurveTo(x, y, x + radius, y);
        this.ctx.closePath();
        this.ctx.fill();
        this.ctx.stroke();
    },

    log: function(msg, type = '') {
        const consoleEl = document.getElementById('simLog');
        if (!consoleEl) return;
        const now = new Date();
        const timeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
        
        let typeClass = '';
        if (type === 'success') typeClass = 'log-success';
        if (type === 'warning') typeClass = 'log-warning';
        if (type === 'danger') typeClass = 'log-danger';
        
        const entry = document.createElement('div');
        entry.className = 'log-entry';
        entry.innerHTML = `<span class="log-time">[${timeStr}]</span> <span class="${typeClass}">${msg}</span>`;
        
        consoleEl.appendChild(entry);
        consoleEl.scrollTop = consoleEl.scrollHeight;
    }
};
