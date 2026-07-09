/**
 * Game Object Factory
 * Creates game objects by combining visual (scene) and physics components
 * This module handles the creation of all game entities
 */

import { mat4, mult, scalem, translate } from '../libs/MV.js';
import { GAME_CONFIG, PHYSICS_CONFIG, LIGHTING_CONFIG } from './config.js';
import { physicsWorld } from './physics.js';
import { scene } from './scene.js';

/**
 * Create outer container walls (boundaries of the game area)
 * @returns {Array} Array of wall objects
 */
export function createOuterWalls() {
    const { outerBoxSize, outerBoxHeight, wallThickness, colors } = GAME_CONFIG;
    const wallHalfHeight = outerBoxHeight / 2;
    const wallHalfSize = outerBoxSize / 2;
    const outerWalls = [];

    // Front wall
    const frontWall = scene.createCube(1.0);
    frontWall.modelMatrix = mult(
        translate(0, 0, wallHalfSize),
        scalem(outerBoxSize, outerBoxHeight, wallThickness)
    );
    frontWall.color = colors.outerWall;
    frontWall.material = LIGHTING_CONFIG.materials.outerWall;
    frontWall.skipPhysicsSync = true;
    frontWall.physicsBody = physicsWorld.createStaticBox(outerBoxSize, outerBoxHeight, wallThickness, 0, 0, wallHalfSize);
    scene.addObject(frontWall);
    outerWalls.push(frontWall);

    // Back wall
    const backWall = scene.createCube(1.0);
    backWall.modelMatrix = mult(
        translate(0, 0, -wallHalfSize),
        scalem(outerBoxSize, outerBoxHeight, wallThickness)
    );
    backWall.color = colors.outerWall;
    backWall.material = LIGHTING_CONFIG.materials.outerWall;
    backWall.skipPhysicsSync = true;
    backWall.physicsBody = physicsWorld.createStaticBox(outerBoxSize, outerBoxHeight, wallThickness, 0, 0, -wallHalfSize);
    scene.addObject(backWall);
    outerWalls.push(backWall);

    // Left wall
    const leftWall = scene.createCube(1.0);
    leftWall.modelMatrix = mult(
        translate(-wallHalfSize, 0, 0),
        scalem(wallThickness, outerBoxHeight, outerBoxSize)
    );
    leftWall.color = colors.outerWall;
    leftWall.material = LIGHTING_CONFIG.materials.outerWall;
    leftWall.skipPhysicsSync = true;
    leftWall.physicsBody = physicsWorld.createStaticBox(wallThickness, outerBoxHeight, outerBoxSize, -wallHalfSize, 0, 0);
    scene.addObject(leftWall);
    outerWalls.push(leftWall);

    // Right wall
    const rightWall = scene.createCube(1.0);
    rightWall.modelMatrix = mult(
        translate(wallHalfSize, 0, 0),
        scalem(wallThickness, outerBoxHeight, outerBoxSize)
    );
    rightWall.color = colors.outerWall;
    rightWall.material = LIGHTING_CONFIG.materials.outerWall;
    rightWall.skipPhysicsSync = true;
    rightWall.physicsBody = physicsWorld.createStaticBox(wallThickness, outerBoxHeight, outerBoxSize, wallHalfSize, 0, 0);
    scene.addObject(rightWall);
    outerWalls.push(rightWall);

    // Bottom (floor)
    const floor = scene.createCube(1.0);
    floor.modelMatrix = mult(
        translate(0, -wallHalfHeight, 0),
        scalem(outerBoxSize, wallThickness, outerBoxSize)
    );
    floor.color = colors.floor;
    floor.material = LIGHTING_CONFIG.materials.floor;
    floor.skipPhysicsSync = true;
    floor.physicsBody = physicsWorld.createStaticBox(outerBoxSize, wallThickness, outerBoxSize, 0, -wallHalfHeight, 0);
    scene.addObject(floor);
    outerWalls.push(floor);

    return outerWalls;
}

/**
 * Create inner box (main game board) with physics mesh
 * @param {Object} mapData - Map data object
 * @param {number} innerBoxY - Y position of inner box center
 * @returns {Promise<Object>} Inner box object
 */
export async function createInnerBox(mapData, innerBoxY) {
    const { innerBoxSize, innerBoxThickness } = GAME_CONFIG;
    const innerBox = scene.createCube(1.0);

    innerBox.modelMatrix = mult(
        translate(0, innerBoxY, 0),
        scalem(innerBoxSize, innerBoxThickness, innerBoxSize)
    );
    innerBox.color = GAME_CONFIG.colors.innerBox;
    innerBox.material = LIGHTING_CONFIG.materials.innerBox;
    innerBox.innerBoxSize = innerBoxSize;
    innerBox.innerBoxThickness = innerBoxThickness;
    innerBox.innerBoxY = innerBoxY;
    innerBox.skipPhysicsSync = true;

    // Load wood texture for the inner box
    try {
        const { texture, sampler } = await scene.loadTexture('assets/wood_floor_deck_diff_1k.png');
        innerBox.texture = texture;
        innerBox.sampler = sampler;
        // Update bind group immediately at object level if object is already added to scene
        if (innerBox.uniformBuffer) {
            scene.updateObjectBindGroup(innerBox);
        }
    } catch (error) {
        console.warn('Failed to load wood texture for inner box:', error);
        // Will use default white texture
    }

    // Create physics body with holes and goal
    const holesData = mapData.holes.map(h => ({ x: h.x, z: h.z, size: h.size }));
    const goalData = mapData.goal ? { x: mapData.goal.x, z: mapData.goal.z, size: mapData.goal.size } : null;
    innerBox.physicsBody = physicsWorld.createKinematicBoardMesh(innerBoxSize, innerBoxThickness, innerBoxY, holesData, goalData);
    scene.addObject(innerBox);

    // Update bind group after adding to scene (in case texture was loaded before addObject)
    if (innerBox.texture && innerBox.sampler) {
        scene.updateObjectBindGroup(innerBox);
    }

    return innerBox;
}

/**
 * Create walls from map data
 * @param {Object} mapData - Map data object
 * @param {number} innerBoxY - Y position of inner box center
 * @returns {Array} Array of wall objects
 */
export function createWallsFromMap(mapData, innerBoxY) {
    const { wallHeight, wallThickness, colors } = GAME_CONFIG;
    const innerBoxTop = innerBoxY + GAME_CONFIG.innerBoxThickness / 2;
    const walls = [];

    mapData.walls.forEach(wall => {
        const wallObj = scene.createCube(1.0);
        let width, depth;

        if (wall.dir === 'x') {
            width = wall.length;
            depth = wallThickness;
        } else {
            width = wallThickness;
            depth = wall.length;
        }

        const wallY = innerBoxTop + wallHeight / 2;
        wallObj.originalPosition = { x: wall.x, y: wallY, z: wall.z };
        wallObj.originalScale = { x: width, y: wallHeight, z: depth };

        const pivotPoint = { x: 0, y: innerBoxY, z: 0 };
        const pivotTranslation = translate(pivotPoint.x, pivotPoint.y, pivotPoint.z);
        const relativePos = translate(wall.x - pivotPoint.x, wallY - pivotPoint.y, wall.z - pivotPoint.z);
        const scaleMatrix = scalem(width, wallHeight, depth);
        const identityRotation = mat4(); // Identity matrix (no rotation initially)
        wallObj.modelMatrix = mult(pivotTranslation, mult(identityRotation, mult(relativePos, scaleMatrix)));
        wallObj.color = colors.wall;
        wallObj.material = LIGHTING_CONFIG.materials.wall;
        wallObj.skipPhysicsSync = true;

        const wallBody = physicsWorld.createKinematicBox(width, wallHeight, depth, wall.x, wallY, wall.z);
        wallObj.physicsBody = wallBody;
        walls.push(wallObj);
        scene.addObject(wallObj);
    });

    return walls;
}

/**
 * Create holes from map data
 * @param {Object} mapData - Map data object
 * @param {number} innerBoxY - Y position of inner box center
 * @returns {Array} Array of hole objects
 */
export function createHolesFromMap(mapData, innerBoxY) {
    const innerBoxTop = innerBoxY + GAME_CONFIG.innerBoxThickness / 2;
    const holes = [];

    mapData.holes.forEach(holeData => {
        const holeY = innerBoxTop + 0.1; // Above surface
        const hole = scene.createHole(holeData.x, holeY, holeData.z, holeData.size);
        hole.originalPosition = { x: holeData.x, y: holeY, z: holeData.z };
        hole.originalScale = { x: holeData.size, y: 0.1, z: holeData.size }; // Keep for physics calculations
        hole.color = GAME_CONFIG.colors.hole;
        hole.material = LIGHTING_CONFIG.materials.hole;
        hole.skipPhysicsSync = true;
        // Create as kinematic trigger - ball can pass through but we can detect it
        hole.physicsBody = physicsWorld.createKinematicTrigger(holeData.size, PHYSICS_CONFIG.triggerHeight, holeData.size, holeData.x, holeY, holeData.z);
        holes.push(hole);
        scene.addObject(hole);
    });

    return holes;
}

/**
 * Create goal marker from map data (as a circular area on the board, similar to holes)
 * @param {Object} mapData - Map data object
 * @param {number} innerBoxY - Y position of inner box center
 * @returns {Object} Goal object
 */
export function createGoalFromMap(mapData, innerBoxY) {
    const { colors } = GAME_CONFIG;
    const goalSize = mapData.goal.size; // Use size from map data (like holes)
    const innerBoxTop = innerBoxY + GAME_CONFIG.innerBoxThickness / 2;
    const goalY = innerBoxTop + 0.1; // Slightly above surface

    // Create goal as a cylinder visual marker (similar to holes)
    const goal = scene.createHole(mapData.goal.x, goalY, mapData.goal.z, goalSize);
    goal.originalPosition = { x: mapData.goal.x, y: goalY, z: mapData.goal.z };
    goal.originalScale = { x: goalSize, y: 0.1, z: goalSize }; // Keep for physics calculations (like holes)
    goal.color = colors.goal;
    goal.material = LIGHTING_CONFIG.materials.goal;
    goal.skipPhysicsSync = true;

    // Create as kinematic trigger - ball can pass through but we can detect it
    goal.physicsBody = physicsWorld.createKinematicTrigger(goalSize, PHYSICS_CONFIG.triggerHeight, goalSize, mapData.goal.x, goalY, mapData.goal.z);
    scene.addObject(goal);

    return goal;
}

/**
 * Create ball at start position
 * @param {Object} mapData - Map data object
 * @param {number} innerBoxY - Y position of inner box center
 * @returns {Object} Ball object
 */
export function createBall(mapData, innerBoxY) {
    const { ballRadius, ballMass, ballStartOffset, colors } = GAME_CONFIG;
    // Calculate ball start position: on top of inner box surface with offset
    const innerBoxTop = innerBoxY + GAME_CONFIG.innerBoxThickness / 2;
    const ballStartY = innerBoxTop + ballRadius + ballStartOffset;
    const ball = scene.createSphere(ballRadius, 3);

    ball.modelMatrix = translate(mapData.start.x, ballStartY, mapData.start.z);
    ball.color = colors.ball;
    ball.material = LIGHTING_CONFIG.materials.ball;
    ball.physicsBody = physicsWorld.createDynamicSphere(ballRadius, ballMass, mapData.start.x, ballStartY, mapData.start.z);
    ball.startPosition = { x: mapData.start.x, y: ballStartY, z: mapData.start.z };
    scene.addObject(ball);

    return ball;
}
