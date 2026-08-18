// Global app lifecycle and UI glue
document.addEventListener('DOMContentLoaded', () => {
    App.init();
});

const App = {
    init: function() {
        // Initialize child modules
        FileShredder.init();
        DiskSimulator.init();
        
        // Setup Event Listeners
        this.setupTabNavigation();
        this.setupSidebarControls();
        this.setupDiskControls();
        
        // Initial configuration triggers
        this.updateAlgoDescription();
    },

    setupTabNavigation: function() {
        const tabButtons = document.querySelectorAll('.tab-btn');
        const viewTabs = document.querySelectorAll('.view-tab');

        tabButtons.forEach(btn => {
            btn.addEventListener('click', () => {
                const targetTabId = btn.getAttribute('data-tab');
                
                // Toggle active tab buttons
                tabButtons.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                // Toggle active views
                viewTabs.forEach(view => {
                    if (view.id === targetTabId) {
                        view.classList.add('active');
                    } else {
                        view.classList.remove('active');
                    }
                });

                // Customize sidebar based on active tab
                const configPasses = document.getElementById('controlGroupPasses');
                const configSpeed = document.getElementById('controlGroupSpeed');
                
                if (targetTabId === 'tabSimulator') {
                    configPasses.style.display = 'flex';
                    configSpeed.style.display = 'flex';
                } else {
                    configPasses.style.display = 'flex';
                    configSpeed.style.display = 'none';
                }

                // If moving to entropy tab and we have active file data, ensure frequency chart redraws cleanly
                if (targetTabId === 'tabEntropy') {
                    setTimeout(() => {
                        const buffer = FileShredder.wipedBuffer || FileShredder.originalBuffer;
                        if (buffer) {
                            const label = FileShredder.wipedBuffer ? 'Wiped / Shredded File' : 'Original File';
                            FileShredder.updateEntropyStats(buffer, label);
                        }
                    }, 50);
                }
            });
        });
    },

    setupSidebarControls: function() {
        const algoSelect = document.getElementById('algoSelect');
        const passesSlider = document.getElementById('passesSlider');
        const passesVal = document.getElementById('passesVal');
        
        // Match slider value when algorithm changes
        algoSelect.addEventListener('change', () => {
            const val = algoSelect.value;
            let defaultPasses = 1;
            
            if (val === 'dod') defaultPasses = 3;
            else if (val === 'nist') defaultPasses = 2;
            else if (val === 'gutmann') defaultPasses = 35;
            
            passesSlider.value = defaultPasses;
            passesVal.innerText = defaultPasses;
            
            this.updateAlgoDescription();
        });

        // Track custom passes adjustment
        passesSlider.addEventListener('input', (e) => {
            passesVal.innerText = e.target.value;
            // Sync with active simulator if running
            if (DiskSimulator.isPlaying) {
                DiskSimulator.totalPasses = parseInt(e.target.value);
            }
        });
        
        // Track simulator speed adjustments
        const speedSlider = document.getElementById('speedSlider');
        const speedVal = document.getElementById('speedVal');
        
        speedSlider.addEventListener('input', (e) => {
            const rpm = e.target.value;
            speedVal.innerText = rpm;
            DiskSimulator.speed = parseInt(rpm);
        });
    },

    setupDiskControls: function() {
        const btnStart = document.getElementById('btnSimStart');
        const btnBadSector = document.getElementById('btnSimBadSector');
        const btnReset = document.getElementById('btnSimReset');
        
        btnStart.addEventListener('click', () => {
            if (DiskSimulator.isPlaying) {
                DiskSimulator.stop();
            } else {
                const algo = document.getElementById('algoSelect').value;
                const passes = parseInt(document.getElementById('passesSlider').value);
                DiskSimulator.start(algo, passes);
            }
        });
        
        btnBadSector.addEventListener('click', () => {
            DiskSimulator.injectRandomBadSector();
        });
        
        btnReset.addEventListener('click', () => {
            DiskSimulator.resetDisk();
        });
    },

    updateAlgoDescription: function() {
        const algo = document.getElementById('algoSelect').value;
        const infoTitle = document.getElementById('infoBoxTitle');
        const infoDesc = document.getElementById('infoBoxDesc');
        
        let title = '';
        let desc = '';
        
        switch (algo) {
            case 'zero':
                title = '<i class="fa-solid fa-circle-notch"></i> Zero Fill';
                desc = 'Overwrites the addressable storage locations with a single character (normally 0x00). Fast, prevents simple software-based recovery tools, but vulnerable to hardware-level magnetic force microscopy forensics on older HDDs.';
                break;
            case 'random':
                title = '<i class="fa-solid fa-shuffle"></i> Random Fill';
                desc = 'Fills the storage areas with random high-entropy bytes. Prevents any byte pattern identification and renders the prior contents completely unreadable, blending the shredded file with system entropy.';
                break;
            case 'dod':
                title = '<i class="fa-solid fa-building-shield"></i> DoD 5220.22-M';
                desc = 'Meets DoD specifications by writing a fixed pattern (0x00), then its complement (0xFF), then a random character, followed by hardware-level validation. Ideal for security compliance.';
                break;
            case 'nist':
                title = '<i class="fa-solid fa-scale-balanced"></i> NIST SP 800-88 R1';
                desc = 'Applies NIST recommendations for clearing data. Writes logical zeroes across storage blocks and verifies the writes, matching the sanitization level required for standard administrative erasure.';
                break;
            case 'gutmann':
                title = '<i class="fa-solid fa-vault"></i> Gutmann Method';
                desc = 'Writes 35 passes, including 27 specialized byte patterns to target various magnetic encoder frequencies on older HDDs, plus 8 random passes. Overkill for SSDs but historically secure.';
                break;
        }
        
        infoTitle.innerHTML = title;
        infoDesc.innerText = desc;
    }
};
