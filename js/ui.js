/**
 * UI Manager for handling all user interface interactions and updates
 */

import { cameraController } from './cameraController.js';

const DEFAULT_MAP = 'maps/default.json';

class UIManager {
    constructor() {
        // Board chosen in the menu; the picker keeps this in sync
        this.selectedMap = DEFAULT_MAP;

        // Cache DOM element references
        this.elements = {
            // Screens
            menuScreen: document.getElementById('menu-screen'),
            loadingScreen: document.getElementById('loading-screen'),
            gameOverScreen: document.getElementById('game-over-screen'),
            controlsOverlay: document.getElementById('controls-overlay'),
            menuError: document.getElementById('menu-error'),

            // Loading screen
            loadingText: document.getElementById('loading-text'),
            loadingProgressBar: document.getElementById('loading-progress-bar'),
            loadingPct: document.getElementById('loading-pct'),

            // Game over screen
            gameOverTitle: document.getElementById('game-over-title'),
            resultTime: document.getElementById('result-time'),
            resultDrops: document.getElementById('result-drops'),

            // Score display - individual elements
            scoreDisplay: document.getElementById('score-display'),
            scoreTime: document.getElementById('score-time'),
            scoreResets: document.getElementById('score-resets'),
            scoreDistance: document.getElementById('score-distance'),
            scoreMap: document.getElementById('score-map'),

            // Buttons
            startGameBtn: document.getElementById('start-game-btn'),
            playAgainBtn: document.getElementById('play-again-btn'),
            menuBtn: document.getElementById('menu-btn'),
            boardPicker: document.getElementById('board-picker'),
            toggleOverlayBtn: document.getElementById('toggle-overlay'),
            toggleIcon: document.getElementById('toggle-icon'),
            resetCameraBtn: document.getElementById('reset-camera'),
            lockToggleBtn: document.getElementById('lock-toggle'),
            lockIcon: document.getElementById('lock-icon'),
        };
    }

    /**
     * Initialize UI - setup event listeners
     * @param {Object} callbacks - Callback functions { onStartGame, onPlayAgain, onMenu, onEscape }
     */
    init(callbacks) {
        this.setupBoardPicker();
        this.setupMenuUI(callbacks);
        this.setupUIControls();
    }

    /**
     * Setup the board picker - a group of buttons acting as radios
     */
    setupBoardPicker() {
        const { boardPicker } = this.elements;
        if (!boardPicker) return;

        const boards = Array.from(boardPicker.querySelectorAll('[data-map]'));
        const preselected = boards.find((board) => board.classList.contains('is-selected'));
        this.selectedMap = preselected?.dataset.map || boards[0]?.dataset.map || DEFAULT_MAP;

        const select = (chosen) => {
            this.selectedMap = chosen.dataset.map;
            boards.forEach((board) => {
                const isChosen = board === chosen;
                board.classList.toggle('is-selected', isChosen);
                board.setAttribute('aria-checked', isChosen ? 'true' : 'false');
            });
        };

        boards.forEach((board, index) => {
            board.addEventListener('click', () => select(board));

            // Arrow keys move between boards, as a radio group should
            board.addEventListener('keydown', (event) => {
                const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
                if (!step) return;
                event.preventDefault();
                const next = boards[(index + step + boards.length) % boards.length];
                select(next);
                next.focus();
            });
        });
    }

    /**
     * Setup menu UI event listeners
     */
    setupMenuUI(callbacks) {
        const { menuScreen, controlsOverlay } = this.elements;

        // Show menu initially
        if (menuScreen) {
            menuScreen.classList.remove('hidden');
            document.body.classList.add('menu-visible');
        }
        if (controlsOverlay) {
            controlsOverlay.style.visibility = 'hidden';
        }

        // Start game button
        if (this.elements.startGameBtn) {
            this.elements.startGameBtn.addEventListener('click', () => {
                const selectedMap = this.selectedMap || DEFAULT_MAP;
                this.showLoading();
                if (callbacks?.onStartGame) {
                    callbacks.onStartGame(selectedMap);
                }
            });
        }

        // Play again button
        if (this.elements.playAgainBtn) {
            this.elements.playAgainBtn.addEventListener('click', () => {
                const selectedMap = this.selectedMap || DEFAULT_MAP;
                if (callbacks?.onPlayAgain) {
                    callbacks.onPlayAgain(selectedMap);
                }
            });
        }

        // Menu button
        if (this.elements.menuBtn) {
            this.elements.menuBtn.addEventListener('click', () => {
                if (callbacks?.onMenu) {
                    callbacks.onMenu();
                }
            });
        }

        // ESC key to return to menu
        window.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && callbacks?.onEscape) {
                callbacks.onEscape();
            }
        });
    }

    /**
     * Setup UI controls (camera controls overlay)
     */
    setupUIControls() {
        const { toggleOverlayBtn, toggleIcon, controlsOverlay } = this.elements;

        // Toggle overlay visibility
        const toggleOverlay = () => {
            if (!controlsOverlay) return;
            controlsOverlay.classList.toggle('collapsed');
            const isCollapsed = controlsOverlay.classList.contains('collapsed');
            if (toggleIcon) {
                toggleIcon.textContent = isCollapsed ? '▾' : '▴';
            }
            if (toggleOverlayBtn) {
                toggleOverlayBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
                toggleOverlayBtn.title = isCollapsed
                    ? 'Show camera controls (H)'
                    : 'Hide camera controls (H)';
            }
        };

        if (toggleOverlayBtn && controlsOverlay) {
            toggleOverlayBtn.addEventListener('click', toggleOverlay);
        }

        // Reset camera button
        if (this.elements.resetCameraBtn) {
            this.elements.resetCameraBtn.addEventListener('click', () => {
                cameraController.reset();
            });
        }

        // Lock/unlock toggle button
        const updateLockIcon = () => {
            const { lockIcon, lockToggleBtn } = this.elements;
            if (lockIcon && lockToggleBtn) {
                const isLocked = cameraController.isLocked;
                lockIcon.textContent = isLocked ? 'Locked' : 'Free';
                lockToggleBtn.classList.toggle('locked', isLocked);
                lockToggleBtn.setAttribute('aria-pressed', isLocked ? 'true' : 'false');
            }
        };

        if (this.elements.lockToggleBtn && this.elements.lockIcon) {
            this.elements.lockToggleBtn.addEventListener('click', () => {
                cameraController.toggleLock();
                updateLockIcon();
            });
            // Set initial state
            updateLockIcon();
        }

        // Keyboard shortcuts
        window.addEventListener('keydown', (event) => {
            const key = event.key.toLowerCase();
            if (key === 'r' && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                cameraController.reset();
            } else if (key === 'l' && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                cameraController.toggleLock();
                updateLockIcon();
            } else if (key === 'h' && !event.ctrlKey && !event.metaKey) {
                event.preventDefault();
                toggleOverlay();
            }
        });
    }

    /**
     * Update loading progress
     * @param {string} text - Loading text
     * @param {number} progress - Progress percentage (0-100)
     */
    updateLoadingProgress(text, progress) {
        if (this.elements.loadingText) {
            this.elements.loadingText.textContent = text;
        }
        if (this.elements.loadingProgressBar) {
            this.elements.loadingProgressBar.style.width = `${progress}%`;
        }
        if (this.elements.loadingPct) {
            this.elements.loadingPct.textContent = Math.round(progress).toString();
        }
    }

    /**
     * Show loading screen
     */
    showLoading() {
        const { menuScreen, loadingScreen, menuError } = this.elements;
        if (menuError) menuError.hidden = true;
        if (menuScreen) menuScreen.classList.add('hidden');
        if (loadingScreen) loadingScreen.classList.remove('hidden');
        document.body.classList.remove('menu-visible');
        document.body.classList.add('loading-visible');
    }

    /**
     * Hide loading screen and show game
     */
    hideLoading() {
        const { loadingScreen, controlsOverlay } = this.elements;
        if (loadingScreen) {
            loadingScreen.classList.add('hidden');
            document.body.classList.remove('loading-visible');
        }
        if (controlsOverlay) {
            controlsOverlay.style.visibility = 'visible';
            controlsOverlay.style.opacity = '1';
        }
    }

    /**
     * Show game over screen
     * @param {Object} stats - Game statistics { time, resets }
     */
    showGameOverScreen(stats) {
        const { gameOverScreen, gameOverTitle, resultTime, resultDrops, controlsOverlay } = this.elements;

        if (gameOverScreen) {
            gameOverScreen.classList.remove('hidden');
            document.body.classList.add('game-over-visible');
        }

        // Update game over message with stats
        if (stats) {
            const minutes = Math.floor(stats.time / 60);
            const seconds = Math.floor(stats.time % 60);
            if (gameOverTitle) gameOverTitle.textContent = 'Board cleared';
            if (resultTime) resultTime.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
            if (resultDrops) resultDrops.textContent = stats.resets.toString();
        }

        if (controlsOverlay) {
            controlsOverlay.style.visibility = 'hidden';
        }
    }

    /**
     * Hide game over screen
     */
    hideGameOverScreen() {
        const { gameOverScreen } = this.elements;
        if (gameOverScreen) {
            gameOverScreen.classList.add('hidden');
            document.body.classList.remove('game-over-visible');
        }
    }

    /**
     * Show menu screen
     */
    showMenu() {
        const { menuScreen, controlsOverlay } = this.elements;
        if (menuScreen) {
            menuScreen.classList.remove('hidden');
            document.body.classList.add('menu-visible');
        }
        if (controlsOverlay) {
            controlsOverlay.style.visibility = 'hidden';
        }
    }

    /**
     * Update score display - individual value updates
     */
    updateScoreTime(timeInSeconds) {
        if (this.elements.scoreTime) {
            const minutes = Math.floor(timeInSeconds / 60);
            const seconds = Math.floor(timeInSeconds % 60);
            this.elements.scoreTime.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        }
    }

    updateScoreResets(resets) {
        if (this.elements.scoreResets) {
            this.elements.scoreResets.textContent = resets.toString();
        }
    }

    updateScoreDistance(distance) {
        if (this.elements.scoreDistance) {
            this.elements.scoreDistance.textContent = distance !== null ? distance.toFixed(1) : '--';
        }
    }

    updateScoreMap(mapName) {
        if (this.elements.scoreMap) {
            this.elements.scoreMap.textContent = mapName || '--';
        }
    }

    /**
     * Show/hide score display
     * @param {boolean} show - Whether to show the score display
     */
    setScoreDisplayVisible(show) {
        if (this.elements.scoreDisplay) {
            this.elements.scoreDisplay.classList.toggle('is-visible', show);
        }
    }

    /**
     * Get canvas element (for initialization)
     * @returns {HTMLCanvasElement|null} Canvas element
     */
    getCanvas() {
        return document.getElementById('webgpu-canvas');
    }

    /**
     * Show an error on the menu screen and send the player back to it
     * @param {string} message - Error message to display
     */
    showError(message) {
        const { loadingScreen, menuError } = this.elements;

        if (loadingScreen) {
            loadingScreen.classList.add('hidden');
            document.body.classList.remove('loading-visible');
        }
        this.showMenu();

        if (menuError) {
            menuError.textContent = message;
            menuError.hidden = false;
        } else {
            console.error(message);
        }
    }

    /**
     * Initialize when DOM is ready
     * @param {Function} callback - Callback to execute when DOM is ready
     */
    onDOMReady(callback) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', callback);
        } else {
            callback();
        }
    }

    /**
     * Update score display with current game state
     * @param {Object} gameState - Game state object
     */
    updateScoreDisplay(gameState) {
        if (!gameState.isRunning) return;

        const elapsed = (performance.now() - gameState.stats.startTime) / 1000;
        this.updateScoreTime(elapsed);
        this.updateScoreResets(gameState.stats.resetCount);

        const { ball, goal } = gameState.gameObjects;
        let distance = null;
        if (ball?.physicsBody && goal) {
            const ballTransform = ball.physicsBody.getWorldTransform();
            const ballOrigin = ballTransform.getOrigin();
            const ballPos = { x: ballOrigin.x(), z: ballOrigin.z() };
            const goalPos = goal.originalPosition || { x: 0, z: 0 };
            distance = Math.sqrt(
                (ballPos.x - goalPos.x) ** 2 +
                (ballPos.z - goalPos.z) ** 2
            );
        }
        this.updateScoreDistance(distance);

        const mapName = gameState.stats.currentMap.split('/').pop().replace('.json', '');
        this.updateScoreMap(mapName);
    }
}

// Export singleton instance
export const uiManager = new UIManager();
