const EntropyAnalyzer = {
    // Calculates Shannon Entropy of an ArrayBuffer
    calculateEntropy: function(arrayBuffer) {
        const view = new Uint8Array(arrayBuffer);
        const len = view.length;
        if (len === 0) return 0;

        const counts = new Float64Array(256);
        for (let i = 0; i < len; i++) {
            counts[view[i]]++;
        }

        let entropy = 0;
        for (let i = 0; i < 256; i++) {
            if (counts[i] > 0) {
                const p = counts[i] / len;
                entropy -= p * Math.log2(p);
            }
        }
        return entropy;
    },

    // Gets byte distribution frequency and metrics
    getByteStats: function(arrayBuffer) {
        const view = new Uint8Array(arrayBuffer);
        const len = view.length;
        const counts = new Uint32Array(256);
        
        for (let i = 0; i < len; i++) {
            counts[view[i]]++;
        }

        let uniqueCount = 0;
        let maxCount = 0;
        let mostFreqByte = 0;
        
        for (let i = 0; i < 256; i++) {
            if (counts[i] > 0) {
                uniqueCount++;
                if (counts[i] > maxCount) {
                    maxCount = counts[i];
                    mostFreqByte = i;
                }
            }
        }

        // Uniformity: Standard deviation relative to uniform distribution
        // For a perfectly uniform file, each of 256 values has freq = len/256
        let variance = 0;
        const idealFreq = len / 256;
        for (let i = 0; i < 256; i++) {
            const diff = counts[i] - idealFreq;
            variance += diff * diff;
        }
        const stdDev = Math.sqrt(variance / 256);
        // Normalize uniformity metric (0% is highly clumped/non-uniform, 100% is perfectly uniform)
        // Max stdDev is when all bytes are one single value (stdDev = sqrt(len^2 * 255/256) ≈ len)
        const maxStdDev = len * 0.998;
        const uniformity = len > 0 ? Math.max(0, Math.min(100, 100 * (1 - (stdDev / maxStdDev)))) : 0;

        return {
            counts: counts,
            uniqueCount: uniqueCount,
            mostFreqByte: mostFreqByte,
            mostFreqCount: maxCount,
            uniformity: uniformity
        };
    },

    // Draws a beautiful gauge on the specified canvas
    drawGauge: function(canvas, entropy) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.clearRect(0, 0, w, h);

        const cx = w / 2;
        const cy = h / 2;
        const radius = Math.min(w, h) / 2 - 10;

        // Base Track (Arc from 135deg to 45deg)
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0.75 * Math.PI, 2.25 * Math.PI);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 12;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Calculate progress arc end angle based on entropy (0 to 8)
        const percentage = Math.min(Math.max(entropy / 8.0, 0), 1);
        const endAngle = 0.75 * Math.PI + (percentage * 1.5 * Math.PI);

        if (percentage > 0.01) {
            // Draw colorful indicator arc
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0.75 * Math.PI, endAngle);
            
            // Color gradient matching security level
            const gradient = ctx.createLinearGradient(0, h, w, 0);
            if (entropy < 4.0) {
                gradient.addColorStop(0, '#ef4444'); // Danger red
                gradient.addColorStop(1, '#ff7b00'); // Orange
            } else if (entropy < 7.0) {
                gradient.addColorStop(0, '#ff7b00');
                gradient.addColorStop(1, '#3b82f6'); // Blue
            } else {
                gradient.addColorStop(0, '#3b82f6');
                gradient.addColorStop(1, '#0df2c9'); // Secure Teal
            }

            ctx.strokeStyle = gradient;
            ctx.lineWidth = 12;
            ctx.lineCap = 'round';
            // Apply glow
            ctx.shadowColor = entropy < 4.0 ? 'rgba(239, 68, 68, 0.3)' : (entropy < 7.0 ? 'rgba(59, 130, 246, 0.3)' : 'rgba(13, 242, 201, 0.4)');
            ctx.shadowBlur = 10;
            ctx.stroke();
            
            // Reset shadow
            ctx.shadowBlur = 0;
        }
    },

    // Draws a dynamic bar chart for byte frequencies
    drawFreqChart: function(canvas, counts) {
        const ctx = canvas.getContext('2d');
        const w = canvas.width = canvas.parentElement.clientWidth || 600;
        const h = canvas.height = 250;
        ctx.clearRect(0, 0, w, h);

        // Find max frequency to scale the chart
        let maxVal = 0;
        for (let i = 0; i < 256; i++) {
            if (counts[i] > maxVal) maxVal = counts[i];
        }

        const paddingLeft = 40;
        const paddingRight = 10;
        const paddingTop = 20;
        const paddingBottom = 30;
        const chartWidth = w - paddingLeft - paddingRight;
        const chartHeight = h - paddingTop - paddingBottom;

        // Draw grid lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = paddingTop + (chartHeight * (i / 4));
            ctx.beginPath();
            ctx.moveTo(paddingLeft, y);
            ctx.lineTo(w - paddingRight, y);
            ctx.stroke();
        }

        // Draw Bars
        const barWidth = chartWidth / 256;
        const gradient = ctx.createLinearGradient(0, h - paddingBottom, 0, paddingTop);
        gradient.addColorStop(0, 'rgba(59, 130, 246, 0.1)'); // Blue transparent
        gradient.addColorStop(0.5, 'rgba(13, 242, 201, 0.4)'); // Cyber Teal semi-trans
        gradient.addColorStop(1, 'rgba(13, 242, 201, 0.85)'); // Bright Teal

        ctx.fillStyle = gradient;

        for (let i = 0; i < 256; i++) {
            const val = counts[i];
            if (val === 0) continue;

            const valHeight = maxVal > 0 ? (val / maxVal) * chartHeight : 0;
            const x = paddingLeft + (i * barWidth);
            const y = h - paddingBottom - valHeight;

            // Draw a subtle bar
            ctx.fillRect(x, y, Math.max(1, barWidth - 0.2), valHeight);
        }

        // Draw axes and labels
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        // X Axis
        ctx.moveTo(paddingLeft, h - paddingBottom);
        ctx.lineTo(w - paddingRight, h - paddingBottom);
        // Y Axis
        ctx.moveTo(paddingLeft, paddingTop);
        ctx.lineTo(paddingLeft, h - paddingBottom);
        ctx.stroke();

        // Labeling
        ctx.fillStyle = '#6b7280';
        ctx.font = '9px monospace';
        ctx.textAlign = 'center';
        
        // X axis labels
        const ticks = [0, 64, 128, 192, 255];
        ticks.forEach(tick => {
            const x = paddingLeft + (tick * barWidth);
            ctx.fillText('0x' + tick.toString(16).toUpperCase().padStart(2, '0'), x, h - paddingBottom + 14);
        });

        // Y axis labels (percentage or counts)
        ctx.textAlign = 'right';
        ctx.fillText(maxVal > 0 ? maxVal : '', paddingLeft - 8, paddingTop + 4);
        ctx.fillText(maxVal > 0 ? Math.round(maxVal / 2) : '', paddingLeft - 8, paddingTop + chartHeight / 2 + 4);
        ctx.fillText('0', paddingLeft - 8, h - paddingBottom + 4);
    }
};
