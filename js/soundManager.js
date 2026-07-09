/**
 * Sound manager for game audio effects
 * Uses Web Audio API to generate procedural sounds
 */

class SoundManager {
    constructor() {
        this.audioContext = null;
        this.masterVolume = 0.5;
        this.enabled = true;
        // Track ball velocity and collision times for sound effects
        this.lastBallVelocity = { x: 0, y: 0, z: 0 };
        this.lastCollisionTime = 0;
        this.init();
    }

    /**
     * Initialize audio context
     */
    init() {
        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            // Resume audio context on first user interaction
            if (this.audioContext.state === 'suspended') {
                document.addEventListener('click', () => {
                    if (this.audioContext && this.audioContext.state === 'suspended') {
                        this.audioContext.resume();
                    }
                }, { once: true });
            }
        } catch (error) {
            console.warn('Web Audio API not supported:', error);
            this.enabled = false;
        }
    }

    /**
     * Ensure audio context is resumed
     */
    ensureAudioContext() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
    }

    /**
     * Play a tone with specified frequency and duration
     * @param {number} frequency - Frequency in Hz
     * @param {number} duration - Duration in seconds
     * @param {string} type - Waveform type ('sine', 'square', 'sawtooth', 'triangle')
     * @param {number} volume - Volume (0-1)
     */
    playTone(frequency, duration, type = 'sine', volume = 0.3) {
        if (!this.enabled || !this.audioContext) return;

        this.ensureAudioContext();

        const oscillator = this.audioContext.createOscillator();
        const gainNode = this.audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(this.audioContext.destination);

        oscillator.type = type;
        oscillator.frequency.value = frequency;

        gainNode.gain.setValueAtTime(0, this.audioContext.currentTime);
        gainNode.gain.linearRampToValueAtTime(volume * this.masterVolume, this.audioContext.currentTime + 0.01);
        gainNode.gain.exponentialRampToValueAtTime(0.01, this.audioContext.currentTime + duration);

        oscillator.start(this.audioContext.currentTime);
        oscillator.stop(this.audioContext.currentTime + duration);
    }

    // The following sound functions were generated using AI
    /**
     * Play ball collision sound
     */
    playCollision() {
        // Short, sharp sound
        this.playTone(200, 0.1, 'square', 0.2);
        setTimeout(() => {
            this.playTone(150, 0.05, 'square', 0.15);
        }, 50);
    }

    /**
     * Play ball movement sound (rolling)
     */
    playRolling() {
        // Low frequency rumble
        const frequency = 120 + Math.random() * 20;
        this.playTone(frequency, 0.15, 'triangle', 0.1);
    }

    /**
     * Play win sound
     */
    playWin() {
        // Ascending chord
        const notes = [261.63, 329.63, 392.00]; // C, E, G
        notes.forEach((freq, i) => {
            setTimeout(() => {
                this.playTone(freq, 0.3, 'sine', 0.4);
            }, i * 100);
        });
    }

    /**
     * Play lose/reset sound
     */
    playReset() {
        // Descending tone
        this.playTone(200, 0.2, 'sawtooth', 0.3);
        setTimeout(() => {
            this.playTone(150, 0.2, 'sawtooth', 0.25);
        }, 100);
    }

    /**
     * Play goal reached sound
     */
    playGoal() {
        // Success sound
        this.playTone(523.25, 0.2, 'sine', 0.5); // C5
        setTimeout(() => {
            this.playTone(659.25, 0.3, 'sine', 0.5); // E5
        }, 150);
    }

    /**
     * Set master volume
     * @param {number} volume - Volume (0-1)
     */
    setVolume(volume) {
        this.masterVolume = Math.max(0, Math.min(1, volume));
    }

    /**
     * Enable/disable sounds
     * @param {boolean} enabled - Whether sounds are enabled
     */
    setEnabled(enabled) {
        this.enabled = enabled;
    }

    /**
     * Update ball movement sounds based on velocity
     * @param {Object} ballPhysicsBody - Ball physics body from Ammo.js
     */
    updateBallSounds(ballPhysicsBody) {
        if (!ballPhysicsBody || !this.enabled) return;

        const velocity = ballPhysicsBody.getLinearVelocity();
        const speed = Math.sqrt(velocity.x() ** 2 + velocity.y() ** 2 + velocity.z() ** 2);

        // Play rolling sound if ball is moving
        if (speed > 0.5) {
            const now = performance.now();
            if (now - this.lastCollisionTime > 200) {
                this.playRolling();
                this.lastCollisionTime = now;
            }
        }

        // Detect collisions (sudden velocity changes)
        const currentVel = {
            x: velocity.x(),
            y: velocity.y(),
            z: velocity.z(),
        };
        const velChange = Math.sqrt(
            (currentVel.x - this.lastBallVelocity.x) ** 2 +
            (currentVel.y - this.lastBallVelocity.y) ** 2 +
            (currentVel.z - this.lastBallVelocity.z) ** 2
        );

        if (velChange > 2.0 && speed > 1.0) {
            this.playCollision();
        }

        this.lastBallVelocity = currentVel;
    }
}

// Export singleton instance
export const soundManager = new SoundManager();
