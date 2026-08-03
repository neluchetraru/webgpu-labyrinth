/**
 * Main entry point for the 3D Labyrinth game
 */

import {
    updateGroundTilt,
    updateInnerBoxRotation,
    checkAndResetBall,
    checkWinCondition
} from './gameLogic.js';
import { cameraController } from './cameraController.js';
import { CAMERA_CONTROLS_CONFIG, GAME_CONFIG } from './config.js';
import { getKeyboardInput, initInput } from './input.js';
import { createDefaultMap, loadMap } from './mapLoader.js';
import {
    createOuterWalls,
    createInnerBox,
    createWallsFromMap,
    createHolesFromMap,
    createGoalFromMap,
    createBall
} from './gameObjects.js';
import { physicsWorld } from './physics.js';
import { initWebGPU } from './renderer.js';
import { scene } from './scene.js';
import { soundManager } from './soundManager.js';
import { uiManager } from './ui.js';

/**
 * Local game state
 * Tracks rendering and physics state
 */
class GameState {
    constructor() {
        this.device = null;
        this.context = null;
        this.lastTime = 0;
        this.isRunning = false;
        this.groundTilt = { x: 0, z: 0 };
        this.gameObjects = {
            outerWalls: [],
            innerBox: null,
            walls: [],
            holes: [],
            goal: null,
            ball: null,
        };
        this.stats = {
            startTime: 0,
            resetCount: 0,
            currentMap: 'default.json',
        };
    }
}

const gameState = new GameState();

/**
 * Clean up current game
 */
function cleanupGame() {
    gameState.isRunning = false;
    scene.clearScene();

    // Hide score display
    uiManager.setScoreDisplayVisible(false);

    // Reset game state
    gameState.gameObjects = {
        outerWalls: [],
        innerBox: null,
        walls: [],
        holes: [],
        goal: null,
        ball: null,
    };
    gameState.groundTilt = { x: 0, z: 0 };
    gameState.stats.resetCount = 0;
    gameState.stats.startTime = 0;
}

/**
 * Initialize the game systems
 * @param {string} mapPath - Path to map file
 */
async function initGame(mapPath = 'maps/default.json') {
    gameState.stats.currentMap = mapPath;
    gameState.stats.startTime = performance.now();
    try {
        // Get canvas element
        const canvas = uiManager.getCanvas();
        if (!canvas) {
            throw new Error('Canvas element not found');
        }

        // Set canvas size to match window
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;

        // Initialize WebGPU
        uiManager.updateLoadingProgress('Initializing WebGPU...', 20);
        const renderer = await initWebGPU(canvas);
        gameState.device = renderer.device;
        gameState.context = renderer.context;

        // Wait for Ammo.js to be available
        if (typeof Ammo === 'undefined') {
            throw new Error('Ammo.js not loaded. Make sure ammo.js is included in index.html');
        }

        // Initialize physics
        uiManager.updateLoadingProgress('Initializing physics...', 40);
        await physicsWorld.init();

        // Initialize scene
        uiManager.updateLoadingProgress('Initializing scene...', 60);
        await scene.init(canvas);

        // Initialize camera controller (camera is already initialized from config in initScene)
        const initialCamera = scene.getCamera();
        cameraController.init(initialCamera);

        // Initialize input handling with camera control callbacks
        initInput({
            onMouseDown: (button, x, y, shiftKey) => {
                if (button === CAMERA_CONTROLS_CONFIG.orbitButton) {
                    if (shiftKey) {
                        cameraController.startPan(x, y);
                    } else {
                        cameraController.startOrbit(x, y);
                    }
                } else if (button === CAMERA_CONTROLS_CONFIG.panButton) {
                    cameraController.startPan(x, y);
                }
            },
            onMouseMove: (x, y) => {
                cameraController.handleMouseMove(x, y);
            },
            onMouseUp: (button) => {
                if (button === CAMERA_CONTROLS_CONFIG.orbitButton) {
                    cameraController.stopOrbit();
                } else if (button === CAMERA_CONTROLS_CONFIG.panButton) {
                    cameraController.stopPan();
                }
            },
            onWheel: (delta) => {
                cameraController.handleWheel(delta);
            },
        });

        // Load map
        uiManager.updateLoadingProgress('Loading map...', 80);
        let mapData;
        try {
            mapData = await loadMap(mapPath);
        } catch (error) {
            console.warn('Failed to load map file, using default map:', error);
            mapData = createDefaultMap();
        }

        // Create game objects
        uiManager.updateLoadingProgress('Creating game world...', 90);
        const outerWalls = createOuterWalls();

        // Create inner box with holes and goal
        const { innerBoxThickness, innerBoxElevation } = GAME_CONFIG;
        const innerBoxY = innerBoxElevation + innerBoxThickness / 2;
        const innerBox = await createInnerBox(mapData, innerBoxY);

        const walls = createWallsFromMap(mapData, innerBoxY);
        const holes = createHolesFromMap(mapData, innerBoxY);
        const goal = createGoalFromMap(mapData, innerBoxY);
        const ball = createBall(mapData, innerBoxY);

        // Store game objects
        gameState.gameObjects = {
            outerWalls,
            innerBox,
            walls,
            holes,
            goal,
            ball,
        };

        uiManager.updateLoadingProgress('Ready!', 100);
        await new Promise(resolve => setTimeout(resolve, 300));

        // Hide loading screen, show game
        uiManager.hideLoading();

        // Start game
        gameState.isRunning = true;

        // Show score display
        uiManager.setScoreDisplayVisible(true);

        // Start the game loop
        requestAnimationFrame(gameLoop);
    } catch (error) {
        console.error('Initialization error:', error);
        uiManager.showError(`The game couldn't start: ${error.message}.`);
    }
}

/**
 * Initialize menu and UI
 */
function init() {
    // Initialize UI with callbacks
    uiManager.init({
        onStartGame: (mapPath) => {
            uiManager.showLoading();
            initGame(mapPath);
        },
        onPlayAgain: (mapPath) => {
            cleanupGame();
            uiManager.hideGameOverScreen();
            uiManager.showLoading();
            initGame(mapPath);
        },
        onMenu: () => {
            cleanupGame();
            uiManager.hideGameOverScreen();
            uiManager.showMenu();
        },
        onEscape: () => {
            if (gameState.isRunning) {
                cleanupGame();
                uiManager.showMenu();
            }
        }
    });
}

/**
 * Main game loop
 * @param {number} currentTime - Current timestamp in milliseconds
 */
function gameLoop(currentTime) {
    if (!gameState.isRunning) return;

    // Calculate delta time
    const dt = gameState.lastTime === 0 ? 0.016 : (currentTime - gameState.lastTime) / 1000.0; // Use 16ms for first frame
    gameState.lastTime = currentTime;

    const clampedDt = Math.min(dt, GAME_CONFIG.maxDeltaTime);
    const keyboardInput = getKeyboardInput();

    // Update tilt based on input
    updateGroundTilt(gameState, keyboardInput);

    // Update inner box rotation and all objects that rotate with it
    updateInnerBoxRotation(gameState);

    // Check if ball has fallen and reset if needed
    checkAndResetBall(gameState);

    // Check win condition
    if (checkWinCondition(gameState)) {
        gameState.isRunning = false;
        soundManager.playWin();
        const elapsed = (performance.now() - gameState.stats.startTime) / 1000;
        uiManager.showGameOverScreen({
            time: elapsed,
            resets: gameState.stats.resetCount
        });
        return;
    }

    // Update ball movement sounds
    const { ball } = gameState.gameObjects;
    if (ball?.physicsBody) {
        soundManager.updateBallSounds(ball.physicsBody);
    }

    // Update score display
    uiManager.updateScoreDisplay(gameState);

    // Update camera animation (spinning)
    cameraController.animate();

    // Only step physics if we have a valid delta time
    if (clampedDt > 0) {
        physicsWorld.step(clampedDt);
        scene.syncPhysicsTransforms();
    }
    scene.render();

    // Continue loop
    requestAnimationFrame(gameLoop);
}

// Start initialization when DOM is ready
uiManager.onDOMReady(init);

// Handle window resize
window.addEventListener('resize', () => {
    const canvas = uiManager.getCanvas();
    if (canvas) {
        scene.handleResize(canvas);
    }
});
