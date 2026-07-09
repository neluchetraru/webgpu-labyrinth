/**
 * Input handling for keyboard and mouse
 */

import { INPUT_CONFIG, CAMERA_CONTROLS_CONFIG } from './config.js';

let keyboardInput = { x: 0, y: 0, z: 0 };
let mouseCallbacks = {
    onMouseDown: null,
    onMouseMove: null,
    onMouseUp: null,
    onWheel: null,
};

/**
 * Check if a key matches any of the mapped keys
 * @param {string} key - The key to check
 * @param {Array<string>} mappings - Array of key strings to match
 * @returns {boolean} True if key matches
 */
function isKeyMapped(key, mappings) {
    return mappings.some(mapped => key.toLowerCase() === mapped.toLowerCase());
}

/**
 * Handle keydown events
 * @param {KeyboardEvent} event - Keyboard event
 */
function handleKeyDown(event) {
    const key = event.key.toLowerCase();
    const speed = INPUT_CONFIG.keyboardSpeed;
    const { keyMappings } = INPUT_CONFIG;

    if (isKeyMapped(key, keyMappings.left)) {
        keyboardInput.x = -speed;
    } else if (isKeyMapped(key, keyMappings.right)) {
        keyboardInput.x = speed;
    } else if (isKeyMapped(key, keyMappings.up)) {
        keyboardInput.z = -speed;
    } else if (isKeyMapped(key, keyMappings.down)) {
        keyboardInput.z = speed;
    } else if (isKeyMapped(key, keyMappings.rotateUp)) {
        keyboardInput.y = speed;
    } else if (isKeyMapped(key, keyMappings.rotateDown)) {
        keyboardInput.y = -speed;
    }
}

/**
 * Handle keyup events
 * @param {KeyboardEvent} event - Keyboard event
 */
function handleKeyUp(event) {
    const key = event.key.toLowerCase();
    const { keyMappings } = INPUT_CONFIG;

    if (isKeyMapped(key, keyMappings.left) || isKeyMapped(key, keyMappings.right)) {
        keyboardInput.x = 0;
    } else if (isKeyMapped(key, keyMappings.up) || isKeyMapped(key, keyMappings.down)) {
        keyboardInput.z = 0;
    } else if (isKeyMapped(key, keyMappings.rotateUp) || isKeyMapped(key, keyMappings.rotateDown)) {
        keyboardInput.y = 0;
    }
}

/**
 * Handle mousedown events
 * @param {MouseEvent} event - Mouse event
 */
function handleMouseDown(event) {
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    // Prevent context menu on right click
    if (event.button === CAMERA_CONTROLS_CONFIG.panButton) {
        event.preventDefault();
    }

    if (mouseCallbacks.onMouseDown) {
        mouseCallbacks.onMouseDown(event.button, x, y, event.shiftKey);
    }
}

/**
 * Handle mousemove events
 * @param {MouseEvent} event - Mouse event
 */
function handleMouseMove(event) {
    const canvas = document.getElementById('webgpu-canvas');
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    if (mouseCallbacks.onMouseMove) {
        mouseCallbacks.onMouseMove(x, y, canvas.width, canvas.height);
    }
}

/**
 * Handle mouseup events
 * @param {MouseEvent} event - Mouse event
 */
function handleMouseUp(event) {
    if (mouseCallbacks.onMouseUp) {
        mouseCallbacks.onMouseUp(event.button);
    }
}

/**
 * Handle wheel events (zoom)
 * @param {WheelEvent} event - Wheel event
 */
function handleWheel(event) {
    event.preventDefault();

    if (mouseCallbacks.onWheel) {
        mouseCallbacks.onWheel(event.deltaY);
    }
}

/**
 * Initialize input handling
 * @param {Object} callbacks - Mouse event callbacks {onMouseDown, onMouseMove, onMouseUp, onWheel}
 */
export function initInput(callbacks = {}) {
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    // Mouse events
    const canvas = document.getElementById('webgpu-canvas');
    if (canvas) {
        canvas.addEventListener('mousedown', handleMouseDown);
        canvas.addEventListener('mousemove', handleMouseMove);
        canvas.addEventListener('mouseup', handleMouseUp);
        canvas.addEventListener('mouseleave', () => {
            // Stop any ongoing operations when mouse leaves canvas
            if (mouseCallbacks.onMouseUp) {
                mouseCallbacks.onMouseUp(0);
                mouseCallbacks.onMouseUp(2);
            }
        });
        canvas.addEventListener('wheel', handleWheel, { passive: false });

        // Prevent context menu on right click
        canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // Store callbacks
    if (callbacks.onMouseDown) mouseCallbacks.onMouseDown = callbacks.onMouseDown;
    if (callbacks.onMouseMove) mouseCallbacks.onMouseMove = callbacks.onMouseMove;
    if (callbacks.onMouseUp) mouseCallbacks.onMouseUp = callbacks.onMouseUp;
    if (callbacks.onWheel) mouseCallbacks.onWheel = callbacks.onWheel;
}

/**
 * Get current keyboard input state
 * @returns {Object} Input state {x, y, z}
 */
export function getKeyboardInput() {
    return { ...keyboardInput };
}
