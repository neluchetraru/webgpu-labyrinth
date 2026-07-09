/**
 * Game Logic Module
 * Handles game state updates, game rules, and transform updates
 */

import { mult, rotateX, rotateZ, scalem, translate } from '../libs/MV.js';
import { GAME_CONFIG } from './config.js';
import { physicsWorld } from './physics.js';
import { soundManager } from './soundManager.js';

/**
 * Update ground tilt based on keyboard input
 * @param {Object} gameState - Game state object
 * @param {Object} keyboardInput - Keyboard input state
 */
export function updateGroundTilt(gameState, keyboardInput) {
    const { tiltSpeed, maxTilt } = GAME_CONFIG;

    if (keyboardInput.x !== 0) {
        gameState.groundTilt.z += keyboardInput.x * tiltSpeed;
        gameState.groundTilt.z = Math.max(-maxTilt, Math.min(maxTilt, gameState.groundTilt.z));
    }

    if (keyboardInput.z !== 0) {
        gameState.groundTilt.x -= keyboardInput.z * tiltSpeed;
        gameState.groundTilt.x = Math.max(-maxTilt, Math.min(maxTilt, gameState.groundTilt.x));
    }
}

/**
 * Update inner box and all objects that rotate with it
 * @param {Object} gameState - Game state object
 */
export function updateInnerBoxRotation(gameState) {
    const { innerBox } = gameState.gameObjects;
    if (!innerBox) return;

    const rotX = rotateX(gameState.groundTilt.x * 180 / Math.PI);
    const rotZ = rotateZ(gameState.groundTilt.z * 180 / Math.PI);
    const rotation = mult(rotX, rotZ);

    // Pivot point for all rotations (center of inner box)
    const pivotPoint = { x: 0, y: innerBox.innerBoxY, z: 0 };

    // Update inner box visual and physics transform
    const innerBoxScale = scalem(innerBox.innerBoxSize, innerBox.innerBoxThickness, innerBox.innerBoxSize);
    const translation = translate(0, innerBox.innerBoxY, 0);
    innerBox.modelMatrix = mult(translation, mult(rotation, innerBoxScale));

    // Update physics body
    physicsWorld.updateBodyRotationAroundPivot(innerBox.physicsBody, gameState.groundTilt.x, gameState.groundTilt.z, pivotPoint);

    // Update walls
    gameState.gameObjects.walls?.forEach(wall => {
        updateObjectTransform(wall, pivotPoint, rotation, gameState.groundTilt);
    });

    // Update holes
    gameState.gameObjects.holes?.forEach(hole => {
        updateObjectTransform(hole, pivotPoint, rotation, gameState.groundTilt);
    });

    // Update goal
    if (gameState.gameObjects.goal) {
        updateObjectTransform(gameState.gameObjects.goal, pivotPoint, rotation, gameState.groundTilt);
    }
}

/**
 * Update object transform to rotate with the inner box
 * @param {Object} object - Object to update
 * @param {Object} pivotPoint - Pivot point for rotation
 * @param {Object} rotation - Rotation matrix
 * @param {Object} groundTilt - Ground tilt state
 */
export function updateObjectTransform(object, pivotPoint, rotation, groundTilt) {
    const pos = object.originalPosition || { x: 0, y: 0, z: 0 };
    const scale = object.originalScale || { x: 1, y: 1, z: 1 };

    const pivotTranslation = translate(pivotPoint.x, pivotPoint.y, pivotPoint.z);
    const relativePos = translate(pos.x - pivotPoint.x, pos.y - pivotPoint.y, pos.z - pivotPoint.z);
    const scaleMatrix = scalem(scale.x, scale.y, scale.z);
    object.modelMatrix = mult(pivotTranslation, mult(rotation, mult(relativePos, scaleMatrix)));

    // Update physics body if present
    if (object.physicsBody) {
        physicsWorld.updateBodyRotationAroundPivot(
            object.physicsBody,
            groundTilt.x,
            groundTilt.z,
            pivotPoint,
            object.originalPosition
        );
    }
}

/**
 * Reset the main board (inner box) physics body and visual representation
 * This resets both the physics body position/rotation and the visual modelMatrix
 * @param {Object} gameState - Game state object
 */
export function resetMainBoard(gameState) {
    const { innerBox } = gameState.gameObjects;
    if (!innerBox || !innerBox.physicsBody) return;

    // Reset physics body to initial position and rotation
    physicsWorld.resetInnerBox(innerBox.physicsBody, innerBox.innerBoxY);

    // Reset visual representation (modelMatrix) to initial state (no rotation)
    const innerBoxScale = scalem(innerBox.innerBoxSize, innerBox.innerBoxThickness, innerBox.innerBoxSize);
    const translation = translate(0, innerBox.innerBoxY, 0);
    innerBox.modelMatrix = mult(translation, innerBoxScale);

    // Reset tilt state
    gameState.groundTilt = { x: 0, z: 0 };
}

/**
 * Check and reset ball if it has fallen or entered a hole
 * @param {Object} gameState - Game state object
 */
export function checkAndResetBall(gameState) {
    const { ball, holes } = gameState.gameObjects;
    if (!ball?.physicsBody) return;

    // Check if ball has fallen below threshold
    if (physicsWorld.hasBallFallen(ball.physicsBody, GAME_CONFIG.ballResetY)) {
        gameState.stats.resetCount++;
        soundManager.playReset();
        physicsWorld.resetBall(ball.physicsBody, ball.startPosition.x, ball.startPosition.y, ball.startPosition.z);
        resetMainBoard(gameState);
        return;
    }

    // Check if ball is inside any hole trigger
    if (holes && holes.length > 0) {
        for (const hole of holes) {
            if (hole.physicsBody && hole.originalScale) {
                const holeSize = hole.originalScale.x; // Hole diameter
                if (physicsWorld.isBallInHole(ball.physicsBody, hole.physicsBody, holeSize)) {
                    gameState.stats.resetCount++;
                    soundManager.playReset();
                    physicsWorld.resetBall(ball.physicsBody, ball.startPosition.x, ball.startPosition.y, ball.startPosition.z);
                    resetMainBoard(gameState);
                    return;
                }
            }
        }
    }
}

/**
 * Check if ball has reached the goal
 * @param {Object} gameState - Game state object
 * @returns {boolean} True if ball reached goal
 */
export function checkWinCondition(gameState) {
    const { ball, goal } = gameState.gameObjects;
    if (!ball?.physicsBody || !goal?.physicsBody) return false;

    // Use size from goal.originalScale.x (like holes use hole.originalScale.x)
    const goalSize = goal.originalScale?.x || GAME_CONFIG.goalSize;

    // Use isBallInGoal function (similar to isBallInHole)
    if (physicsWorld.isBallInGoal(ball.physicsBody, goal.physicsBody, goalSize)) {
        soundManager.playGoal();
        return true;
    }
    return false;
}
