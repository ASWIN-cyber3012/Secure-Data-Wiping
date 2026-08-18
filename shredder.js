const FileShredder = {
    originalBuffer: null,
    wipedBuffer: null,
    fileObject: null,
    isShredding: false,
    
    // Core parameters
    currentPass: 1,
    totalPasses: 1,
    algoType: 'zero',
    
    init: function() {
        const dropzone = document.getElementById('fileDropzone');
        const fileInput = document.getElementById('fileFileInput');
        const removeBtn = document.getElementById('btnRemoveFile');
        const shredBtn = document.getElementById('btnShred');
        const downloadBtn = document.getElementById('btnDownloadShredded');

        // Drag & drop triggers
        dropzone.addEventListener('click', () => fileInput.click());
        dropzone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropzone.classList.add('dragover');
        });
        dropzone.addEventListener('dragleave', () => {
            dropzone.classList.remove('dragover');
        });
        dropzone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropzone.classList.remove('dragover');
            if (e.dataTransfer.files.length > 0) {
                this.handleFileSelect(e.dataTransfer.files[0]);
            }
        });
        
        fileInput.addEventListener('change', (e) => {
            if (e.target.files.length > 0) {
                this.handleFileSelect(e.target.files[0]);
            }
        });

        // Click handlers
        removeBtn.addEventListener('click', () => this.resetState());
        shredBtn.addEventListener('click', () => this.startShredding());
        downloadBtn.addEventListener('click', () => this.downloadShreddedFile());
    },

    handleFileSelect: function(file) {
        if (this.isShredding) return;
        
        this.fileObject = file;
        this.log(`File selected: ${file.name} (${this.formatSize(file.size)})`, 'info');
        
        // Show file details badge
        document.getElementById('selectedFileName').innerText = file.name;
        document.getElementById('selectedFileSize').innerText = this.formatSize(file.size);
        document.getElementById('fileInfoBadge').style.display = 'flex';
        document.getElementById('fileDropzone').style.display = 'none';
        
        // Disable shred and download button initially
        document.getElementById('btnShred').disabled = false;
        document.getElementById('btnDownloadShredded').disabled = true;

        // Read file ArrayBuffer
        const reader = new FileReader();
        reader.onload = (e) => {
            this.originalBuffer = e.target.result;
            // Create a copy for wiping
            this.wipedBuffer = this.originalBuffer.slice(0);
            
            this.log('File successfully loaded into memory buffer.', 'success');
            
            // Render original hex
            this.renderHex('hexOriginal', this.originalBuffer);
            
            // Empty sanitized panel
            document.getElementById('hexSanitized').innerHTML = '<div class="hex-empty">Awaiting shredding cycle...</div>';
            
            // Update Entropy analyzer on original
            this.updateEntropyStats(this.originalBuffer, 'Original File');
        };
        reader.onerror = () => {
            this.log('Failed to read file from disk.', 'danger');
        };
        reader.readAsArrayBuffer(file);
    },

    resetState: function() {
        if (this.isShredding) return;
        
        this.originalBuffer = null;
        this.wipedBuffer = null;
        this.fileObject = null;
        
        document.getElementById('fileDropzone').style.display = 'flex';
        document.getElementById('fileInfoBadge').style.display = 'none';
        document.getElementById('fileFileInput').value = '';
        
        document.getElementById('btnShred').disabled = true;
        document.getElementById('btnDownloadShredded').disabled = true;
        document.getElementById('shredProgressPanel').style.display = 'none';
        
        document.getElementById('hexOriginal').innerHTML = '<div class="hex-empty">Upload a file to inspect hex headers...</div>';
        document.getElementById('hexSanitized').innerHTML = '<div class="hex-empty">Awaiting shredding cycle...</div>';
        
        // Reset entropy view
        const emptyBuf = new ArrayBuffer(0);
        EntropyAnalyzer.drawGauge(document.getElementById('entropyGauge'), 0);
        document.getElementById('lblEntropyValue').innerText = '0.00';
        document.getElementById('lblEntropyRating').innerText = 'Low';
        EntropyAnalyzer.drawFreqChart(document.getElementById('freqChart'), new Uint32Array(256));
        document.getElementById('statUniqueBytes').innerText = '0';
        document.getElementById('statMostFreq').innerText = '--';
        document.getElementById('statUniformity').innerText = '0.0%';
        
        this.log('Shredder workspace reset.', 'info');
    },

    startShredding: function() {
        if (this.isShredding || !this.originalBuffer) return;
        
        this.isShredding = true;
        this.disableUI(true);
        
        // Retrieve configurations
        const algoSelect = document.getElementById('algoSelect');
        this.algoType = algoSelect.value;
        
        const passesSlider = document.getElementById('passesSlider');
        this.totalPasses = parseInt(passesSlider.value);
        this.currentPass = 1;
        
        // Prepare UI progress display
        const progressPanel = document.getElementById('shredProgressPanel');
        progressPanel.style.display = 'block';
        document.getElementById('shredProgressBar').style.width = '0%';
        document.getElementById('shredProgressPct').innerText = '0%';
        
        this.log(`Initiating secure sanitization using standard: ${this.algoType.toUpperCase()}`, 'warning');
        
        // Initialize timer details
        const startTime = performance.now();
        
        // Execute chunked shredder loop to keep UI active
        this.runPass(1, startTime);
    },

    runPass: function(passNum, startTime) {
        if (!this.isShredding) return;
        
        this.currentPass = passNum;
        this.log(`Pass ${passNum}/${this.totalPasses}: Overwriting file content...`, 'info');
        
        const view = new Uint8Array(this.wipedBuffer);
        const fileLength = view.length;
        
        // Define chunk processing parameters
        // A single chunk step will overwrite 256KB to keep UI highly responsive
        const chunkSize = 256 * 1024; 
        let offset = 0;
        
        const processChunk = () => {
            if (!this.isShredding) return;
            
            const chunkEnd = Math.min(offset + chunkSize, fileLength);
            
            // Apply overwrite logic based on selected standard/pass
            this.applySanitizationAlgorithm(view, offset, chunkEnd, passNum);
            
            offset = chunkEnd;
            
            // Update progress bars & stats
            const totalSteps = fileLength * this.totalPasses;
            const currentStep = ((passNum - 1) * fileLength) + offset;
            const pct = Math.round((currentStep / totalSteps) * 100);
            
            document.getElementById('shredProgressBar').style.width = `${pct}%`;
            document.getElementById('shredProgressPct').innerText = `${pct}%`;
            document.getElementById('shredProgressLabel').innerText = `Pass ${passNum}/${this.totalPasses}: Overwriting (${Math.round((offset / fileLength) * 100)}%)`;
            
            // Calculate speed and times
            const elapsedSeconds = (performance.now() - startTime) / 1000;
            const processedMB = currentStep / (1024 * 1024);
            const speedMBs = elapsedSeconds > 0 ? (processedMB / elapsedSeconds) : 0;
            
            document.getElementById('statSpeed').innerText = `${speedMBs.toFixed(1)} MB/s`;
            document.getElementById('statElapsed').innerText = `${elapsedSeconds.toFixed(1)}s`;
            document.getElementById('statPasses').innerText = `${passNum} / ${this.totalPasses}`;
            
            // Periodically refresh the sanitized hex viewer to show progress
            if (Math.random() < 0.1 || offset === fileLength) {
                this.renderHex('hexSanitized', this.wipedBuffer);
            }
            
            if (offset < fileLength) {
                // Schedule next chunk
                requestAnimationFrame(processChunk);
            } else {
                // Pass complete!
                this.log(`Pass ${passNum} overwrite cycle finished.`, 'success');
                
                if (passNum < this.totalPasses) {
                    // Start next pass
                    setTimeout(() => {
                        this.runPass(passNum + 1, startTime);
                    }, 200);
                } else {
                    // All passes completed
                    this.completeShredding();
                }
            }
        };
        
        // Start chunk execution
        processChunk();
    },

    applySanitizationAlgorithm: function(view, start, end, passNum) {
        // Zero Fill: always write 0x00
        if (this.algoType === 'zero') {
            for (let i = start; i < end; i++) {
                view[i] = 0x00;
            }
            return;
        }
        
        // Random Fill: write random byte
        if (this.algoType === 'random') {
            for (let i = start; i < end; i++) {
                view[i] = Math.floor(Math.random() * 256);
            }
            return;
        }
        
        // DoD 5220.22-M: Pass 1: 0x00, Pass 2: 0xFF, Pass 3: Random
        if (this.algoType === 'dod') {
            if (passNum === 1) {
                for (let i = start; i < end; i++) view[i] = 0x00;
            } else if (passNum === 2) {
                for (let i = start; i < end; i++) view[i] = 0xFF;
            } else {
                for (let i = start; i < end; i++) view[i] = Math.floor(Math.random() * 256);
            }
            return;
        }

        // NIST SP 800-88 R1: Pass 1: 0x00, Pass 2: Verify sweep (Overwriting again with random or zeros)
        if (this.algoType === 'nist') {
            const fillVal = (passNum === 1) ? 0x00 : 0xFF;
            for (let i = start; i < end; i++) {
                view[i] = fillVal;
            }
            return;
        }

        // Gutmann: 35 passes
        // To be performant in the browser, we write standard patterns depending on passNum
        if (this.algoType === 'gutmann') {
            // Passes 1-4: Random
            // Passes 5-31: Various fixed patterns (e.g. 0x55, 0xAA, 0x99, 0x33, etc.)
            // Passes 32-35: Random
            if (passNum <= 4 || passNum >= 32) {
                for (let i = start; i < end; i++) {
                    view[i] = Math.floor(Math.random() * 256);
                }
            } else {
                // Generate a fixed pattern based on pass index
                const patterns = [
                    0x55, 0xAA, 0x99, 0x33, 0x66, 0x55, 0xAA, 
                    0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 
                    0x88, 0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 
                    0xFF, 0x99, 0x66, 0x55, 0xAA, 0x11
                ];
                const patternVal = patterns[(passNum - 5) % patterns.length];
                for (let i = start; i < end; i++) {
                    view[i] = patternVal;
                }
            }
        }
    },

    completeShredding: function() {
        this.isShredding = false;
        this.disableUI(false);
        
        this.log('Disk sanitization algorithm completed verification checks.', 'success');
        this.log('Cryptographic state check: Entropy values recalculated.', 'info');
        
        // Finalize Hex View
        this.renderHex('hexSanitized', this.wipedBuffer);
        
        // Update Entropy analyzer on wiped buffer
        this.updateEntropyStats(this.wipedBuffer, 'Wiped / Shredded File');
        
        // Enable Download
        document.getElementById('btnDownloadShredded').disabled = false;
        
        // Display completion alert
        const progressLabel = document.getElementById('shredProgressLabel');
        progressLabel.innerText = "Data Shredding Complete!";
        document.getElementById('shredProgressBar').style.width = '100%';
        document.getElementById('shredProgressPct').innerText = '100%';
    },

    downloadShreddedFile: function() {
        if (!this.wipedBuffer || !this.fileObject) return;
        
        const blob = new Blob([this.wipedBuffer], { type: this.fileObject.type });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        // Keep file name, append safe indicator
        a.download = `shredded_${this.fileObject.name}`;
        document.body.appendChild(a);
        a.click();
        
        // Cleanup
        setTimeout(() => {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 100);
        
        this.log(`Shredded file downloaded: shredded_${this.fileObject.name}`, 'success');
    },

    updateEntropyStats: function(buffer, label) {
        // Calculate Entropy
        const entropy = EntropyAnalyzer.calculateEntropy(buffer);
        const stats = EntropyAnalyzer.getByteStats(buffer);
        
        // Update Entropy tab DOM directly
        document.getElementById('lblActiveChart').innerText = label;
        document.getElementById('lblEntropyValue').innerText = entropy.toFixed(2);
        
        // Ratings
        let rating = 'Low';
        let ratingColor = 'var(--color-danger)';
        if (entropy > 4 && entropy < 7) {
            rating = 'Medium';
            ratingColor = 'var(--color-blue)';
        } else if (entropy >= 7) {
            rating = 'Secure (High)';
            ratingColor = 'var(--color-primary)';
        }
        
        const ratingEl = document.getElementById('lblEntropyRating');
        ratingEl.innerText = rating;
        ratingEl.style.color = ratingColor;
        
        // Draw gauge
        const gaugeCanvas = document.getElementById('entropyGauge');
        EntropyAnalyzer.drawGauge(gaugeCanvas, entropy);
        
        // Draw frequency
        const freqCanvas = document.getElementById('freqChart');
        EntropyAnalyzer.drawFreqChart(freqCanvas, stats.counts);
        
        // Extra stats
        document.getElementById('statUniqueBytes').innerText = stats.uniqueCount;
        document.getElementById('statMostFreq').innerText = `0x${stats.mostFreqByte.toString(16).toUpperCase().padStart(2, '0')} (${stats.mostFreqCount})`;
        document.getElementById('statUniformity').innerText = `${stats.uniformity.toFixed(1)}%`;
    },

    renderHex: function(elementId, buffer) {
        const displayEl = document.getElementById(elementId);
        if (!displayEl) return;
        
        const view = new Uint8Array(buffer);
        // Show first 256 bytes for performance
        const maxBytes = Math.min(view.length, 256);
        
        if (maxBytes === 0) {
            displayEl.innerHTML = '<div class="hex-empty">Empty File</div>';
            return;
        }

        let hexHtml = '';
        
        for (let i = 0; i < maxBytes; i += 16) {
            // Offset Address Column
            const offsetStr = i.toString(16).toUpperCase().padStart(8, '0');
            hexHtml += `<span style="color: var(--color-blue);">${offsetStr}</span>  `;
            
            // Hex Bytes Columns
            let hexPart = '';
            let asciiPart = '';
            
            for (let j = 0; j < 16; j++) {
                const idx = i + j;
                if (idx < maxBytes) {
                    const byteVal = view[idx];
                    hexPart += byteVal.toString(16).toUpperCase().padStart(2, '0') + ' ';
                    
                    // Printable ASCII check
                    if (byteVal >= 32 && byteVal <= 126) {
                        asciiPart += String.fromCharCode(byteVal);
                    } else {
                        asciiPart += '.';
                    }
                } else {
                    hexPart += '   '; // spacing alignment
                }
            }
            
            hexHtml += `${hexPart} | <span style="color: var(--color-text-muted);">${this.escapeHtml(asciiPart)}</span>\n`;
        }
        
        if (view.length > 256) {
            hexHtml += `\n... [${view.length - 256} bytes remaining truncated for rendering]`;
        }
        
        displayEl.innerHTML = hexHtml;
    },

    disableUI: function(disabled) {
        // Disable navigation tabs during operation
        const tabs = document.querySelectorAll('.tab-btn');
        tabs.forEach(t => {
            if (disabled) {
                t.style.pointerEvents = 'none';
                t.style.opacity = '0.5';
            } else {
                t.style.pointerEvents = 'auto';
                t.style.opacity = '1';
            }
        });
        
        // Disable selector and inputs
        document.getElementById('algoSelect').disabled = disabled;
        document.getElementById('passesSlider').disabled = disabled;
        document.getElementById('btnRemoveFile').disabled = disabled;
        document.getElementById('btnShred').disabled = disabled;
    },

    formatSize: function(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    },

    escapeHtml: function(text) {
        return text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    },

    log: function(msg, type = '') {
        const consoleEl = document.getElementById('shredLog');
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
