import { CAMERA_CONTROLS_CONFIG } from './config.js';
import { scene } from './scene.js';
import { add, normalize, scale, subtract, vec3 } from '../libs/MV.js';
import { Quaternion } from '../libs/quaternion.js';

class CameraController {
    constructor() {
        this.isLocked = false;
        this.isOrbiting = false;
        this.isPanning = false;
        this.isDollying = false;
        this.lastMouseX = 0;
        this.lastMouseY = 0;

        this.q_rot = new Quaternion();
        this.q_inc = new Quaternion();

        this.a = vec3(0, 0, 0);

        this.c = vec3(0, 0, 0);

        this.up = vec3(0, 1, 0);

        this.z_eye = 3.0;

        this.x_pan = 0.0;
        this.y_pan = 0.0;

        this.x = vec3(1, 0, 0);
        this.y = vec3(0, 1, 0);

        this.rolling = false;
        this.spinning = false;
        this.moved = false;
        this.lastRollTime = null;
        this.prevSpherePos = null;

        this.initialState = null;

        this.canvas = null;
    }

    /**
     * Project mouse coordinates to sphere surface
     * @param {number} x - Mouse X position
     * @param {number} y - Mouse Y position
     * @returns {vec3} Normalized vector on sphere
     */
    projectToSphere(x, y) {
        if (!this.canvas) {
            this.canvas = document.getElementById('webgpu-canvas');
        }
        if (!this.canvas) return vec3(0, 0, 1);

        const normalizedX = 1.0 - (2.0 * x / this.canvas.width);
        const normalizedY = (2.0 * y / this.canvas.height) - 1.0;

        const d = Math.sqrt(normalizedX * normalizedX + normalizedY * normalizedY);
        const radius = 1; // Sphere radius for trackball

        let z;
        if (d < radius * 0.7071067811865475) {
            z = Math.sqrt(radius * radius - d * d);
        } else {
            const t = radius / Math.sqrt(2.0);
            z = t * t / d;
        }

        return normalize(vec3(normalizedX, normalizedY, z));
    }

    /**
     * Initialize camera controller with initial camera state
     * @param {Object} camera - Camera object with eye, lookat, up
     */
    init(camera) {
        this.initialState = {
            eye: [...camera.eye],
            lookat: [...camera.lookat],
            up: [...camera.up],
        };

        this.a = vec3(...camera.lookat);
        this.c = vec3(...camera.lookat);
        this.up = vec3(...camera.up);

        const eyeToTarget = subtract(camera.eye, camera.lookat);
        this.z_eye = Math.sqrt(
            eyeToTarget[0] ** 2 + eyeToTarget[1] ** 2 + eyeToTarget[2] ** 2
        );

        const forward = normalize(eyeToTarget);
        const defaultForward = vec3(0, 0, 1);

        const dot = forward[0] * defaultForward[0] + forward[1] * defaultForward[1] + forward[2] * defaultForward[2];
        if (Math.abs(dot + 1) < 0.001) {
            this.q_rot.make_rot_angle_axis(Math.PI, this.y);
        } else {
            this.q_rot.make_rot_vec2vec(defaultForward, forward);
        }

        this.x_pan = 0.0;
        this.y_pan = 0.0;

        this.updateCamera();
    }

    /**
     * Start trackball operation
     * @param {number} x - Mouse X position
     * @param {number} y - Mouse Y position
     */
    startOrbit(x, y) {
        if (this.isLocked) return;
        this.isOrbiting = true;
        this.rolling = true;
        this.lastMouseX = x;
        this.lastMouseY = y;

        // Stop spinning when starting a new drag
        if (this.spinning) {
            this.q_inc.setIdentity();
            this.spinning = false;
        }

        this.lastRollTime = null;
        this.prevSpherePos = this.projectToSphere(x, y);
        this.updateCursor('grabbing');
    }

    /**
     * Start pan operation
     * @param {number} x - Mouse X position
     * @param {number} y - Mouse Y position
     */
    startPan(x, y) {
        if (this.isLocked) return;
        this.isPanning = true;
        this.lastMouseX = x;
        this.lastMouseY = y;
        this.updateCursor('move');
    }

    /**
     * Start dolly operation (zoom)
     * @param {number} x - Mouse X position
     * @param {number} y - Mouse Y position
     */
    startDolly(x, y) {
        if (this.isLocked) return;
        this.isDollying = true;
        this.lastMouseX = x;
        this.lastMouseY = y;
        this.updateCursor('ns-resize');
    }

    /**
     * Handle mouse move
     * @param {number} x - Mouse X position
     * @param {number} y - Mouse Y position
     */
    handleMouseMove(x, y) {
        if (this.isLocked) return;

        const dx = x - this.lastMouseX;
        const dy = y - this.lastMouseY;

        if (this.isOrbiting && this.prevSpherePos !== null && this.rolling) {
            const currSpherePos = this.projectToSphere(x, y);
            this.q_inc.make_rot_vec2vec(this.prevSpherePos, currSpherePos);

            const q_temp = new Quaternion(this.q_inc);
            q_temp.multiply(this.q_rot);
            q_temp.normalize();
            this.q_rot.set(q_temp);

            this.moved = true;
            this.lastRollTime = Date.now();
            this.prevSpherePos = currSpherePos;
            this.updateCamera();
        } else if (this.isPanning) {
            // Pan: move target in camera's right/up directions
            this.x_pan += dx * CAMERA_CONTROLS_CONFIG.panSpeed;
            this.y_pan += -dy * CAMERA_CONTROLS_CONFIG.panSpeed;
            this.updateCamera();
        } else if (this.isDollying) {
            // Dolly (zoom)
            this.z_eye += -dy * CAMERA_CONTROLS_CONFIG.zoomSpeed * 0.1;
            this.z_eye = Math.max(
                CAMERA_CONTROLS_CONFIG.minDistance,
                Math.min(CAMERA_CONTROLS_CONFIG.maxDistance, this.z_eye)
            );
            this.updateCamera();
        }

        this.lastMouseX = x;
        this.lastMouseY = y;
    }

    /**
     * Handle mouse wheel (zoom)
     * @param {number} delta - Wheel delta (positive = zoom in, negative = zoom out)
     */
    handleWheel(delta) {
        if (this.isLocked) return;

        const deltaScaled = delta * CAMERA_CONTROLS_CONFIG.zoomSpeed * 0.1;
        this.z_eye += deltaScaled;
        this.z_eye = Math.max(
            CAMERA_CONTROLS_CONFIG.minDistance,
            Math.min(CAMERA_CONTROLS_CONFIG.maxDistance, this.z_eye)
        );
        this.updateCamera();
    }

    /**
     * Stop orbit operation
     */
    stopOrbit() {
        this.isOrbiting = false;
        this.rolling = false;

        // Check if we should start spinning
        if (this.lastRollTime !== null) {
            const elapsedTime = Date.now() - this.lastRollTime;
            if (elapsedTime <= 20 && this.moved) {
                // Start spinning if mouseup is within 20ms of last roll event
                this.spinning = true;
            } else {
                // Stop spinning
                this.q_inc.setIdentity();
                this.spinning = false;
            }
        } else {
            this.q_inc.setIdentity();
            this.spinning = false;
        }

        this.prevSpherePos = null;
        this.updateCursor('grab');
    }

    /**
     * Stop pan operation
     */
    stopPan() {
        this.isPanning = false;
        this.updateCursor('grab');
    }

    /**
     * Stop dolly operation
     */
    stopDolly() {
        this.isDollying = false;
        this.updateCursor('grab');
    }

    /**
     * Update camera position based on quaternion rotation
     */
    updateCamera() {
        // Calculate new look-at point c with panning displacement
        const rotatedX = this.q_rot.apply(this.x);
        const rotatedY = this.q_rot.apply(this.y);
        const panOffset = add(
            scale(this.x_pan, rotatedX),
            scale(this.y_pan, rotatedY)
        );
        this.c = subtract(this.a, panOffset);

        // Calculate eye position: add rotated (0, 0, z_eye) to look-at point c
        const rotatedEyeOffset = this.q_rot.apply(vec3(0, 0, this.z_eye));
        const eyePos = add(rotatedEyeOffset, this.c);
        const rotatedUp = this.q_rot.apply(this.y);

        // Update scene camera
        scene.updateCamera({
            eye: eyePos,
            lookat: this.c,
            up: rotatedUp,
        });
    }

    /**
     * Animate continuous spinning
     * Should be called every frame during animation loop
     */
    animate() {
        if (this.spinning) {
            // Apply the rotation: q_rot = q_inc * q_rot
            const q_temp = new Quaternion(this.q_inc);
            q_temp.multiply(this.q_rot);
            this.q_rot.set(q_temp);
            this.q_rot.normalize();


            // Apply damping to gradually reduce rotation (friction)
            const e = this.q_inc.elements;
            const imag = vec3(e[0], e[1], e[2]);
            const real = e[3];

            // Calculate rotation angle
            const clampedReal = Math.max(-1, Math.min(1, Math.abs(real)));
            const angle = 2 * Math.acos(clampedReal);
            const imagLength = Math.sqrt(imag[0] ** 2 + imag[1] ** 2 + imag[2] ** 2);

            // Damping factor (0.98 = reduce by 2% per frame)
            const damping = 0.98;

            // If rotation is very small, stop spinning
            if (angle < 0.001 || imagLength < 0.001) {
                this.q_inc.setIdentity();
                this.spinning = false;
            } else {
                // Reduce the rotation angle by damping factor
                const newAngle = angle * damping;
                const axis = imagLength > 0.001 ? normalize(imag) : vec3(0, 1, 0);
                this.q_inc.make_rot_angle_axis(newAngle, axis);
            }

            this.updateCamera();
        }

        // Reset moved flag after animation frame
        this.moved = false;
    }

    /**
     * Reset camera to initial state
     */
    reset() {
        if (!this.initialState) return;

        this.a = vec3(...this.initialState.lookat);
        this.c = vec3(...this.initialState.lookat);
        this.up = vec3(...this.initialState.up);

        const eyeToTarget = subtract(this.initialState.eye, this.initialState.lookat);
        this.z_eye = Math.sqrt(
            eyeToTarget[0] ** 2 + eyeToTarget[1] ** 2 + eyeToTarget[2] ** 2
        );

        const forward = normalize(eyeToTarget);
        const defaultForward = vec3(0, 0, 1);
        const dot = forward[0] * defaultForward[0] + forward[1] * defaultForward[1] + forward[2] * defaultForward[2];

        if (Math.abs(dot + 1) < 0.001) {
            this.q_rot.make_rot_angle_axis(Math.PI, this.y);
        } else {
            this.q_rot.make_rot_vec2vec(defaultForward, forward);
        }

        this.x_pan = 0.0;
        this.y_pan = 0.0;
        this.q_inc.setIdentity();
        this.spinning = false;

        this.updateCamera();
    }

    /**
     * Update canvas cursor style
     * @param {string} cursor - Cursor style name
     */
    updateCursor(cursor) {
        if (!this.canvas) {
            this.canvas = document.getElementById('webgpu-canvas');
        }
        if (this.canvas) {
            this.canvas.style.cursor = cursor;
        }
    }

    /**
     * Lock camera controls
     */
    lock() {
        this.isLocked = true;
        this.isOrbiting = false;
        this.isPanning = false;
        this.isDollying = false;
        this.rolling = false;
        this.spinning = false;
        this.updateCursor('default');
    }

    /**
     * Unlock camera controls
     */
    unlock() {
        this.isLocked = false;
        this.updateCursor('grab');
    }

    /**
     * Toggle lock state
     */
    toggleLock() {
        if (this.isLocked) {
            this.unlock();
        } else {
            this.lock();
        }
        return this.isLocked;
    }
}

// Export singleton instance
export const cameraController = new CameraController();
