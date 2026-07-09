/**
 * Physics system using ammo.js
 * Manages the physics world, rigid bodies, and simulation
 */

import { PHYSICS_CONFIG, GAME_CONFIG } from './config.js';

// Bullet Physics collision flag
const CF_STATIC_OBJECT = PHYSICS_CONFIG.CF_STATIC_OBJECT;
const CF_KINEMATIC_OBJECT = PHYSICS_CONFIG.CF_KINEMATIC_OBJECT;
const CF_NO_CONTACT_RESPONSE = PHYSICS_CONFIG.CF_NO_CONTACT_RESPONSE;
const DISABLE_DEACTIVATION = PHYSICS_CONFIG.DISABLE_DEACTIVATION;

/**
 * Physics World Manager
 * Encapsulates all physics simulation state and operations
 */
class PhysicsWorld {
    constructor() {
        this.physicsWorld = null;
        this.dispatcher = null;
        this.collisionConfiguration = null;
        this.broadphase = null;
        this.solver = null;

        // Temporary objects for calculations (reused to avoid allocations)
        this._tmpTransform = null;
        this._tmpQuat = null;
        this._tmpVec = null;
    }

    /**
     * Initialize the physics world
     * @returns {Promise<void>}
     */
    async init() {
        if (typeof Ammo === 'undefined') {
            throw new Error('Ammo.js is not loaded');
        }
        try {
            await Ammo();
        } catch (error) {
            console.error('Error initializing physics:', error);
        }

        this.collisionConfiguration = new Ammo.btDefaultCollisionConfiguration();
        this.dispatcher = new Ammo.btCollisionDispatcher(this.collisionConfiguration);
        this.broadphase = new Ammo.btDbvtBroadphase();
        this.solver = new Ammo.btSequentialImpulseConstraintSolver();

        this.physicsWorld = new Ammo.btDiscreteDynamicsWorld(
            this.dispatcher,
            this.broadphase,
            this.solver,
            this.collisionConfiguration
        );

        this.physicsWorld.getSolverInfo().set_m_splitImpulse(1);
        const gravity = new Ammo.btVector3(
            GAME_CONFIG.gravity.x,
            GAME_CONFIG.gravity.y,
            GAME_CONFIG.gravity.z
        );

        this.physicsWorld.setGravity(gravity);

        this._tmpTransform = new Ammo.btTransform();
        this._tmpQuat = new Ammo.btQuaternion();
        this._tmpVec = new Ammo.btVector3();
    }

    /**
     * Step the physics simulation forward
     * @param {number} dt - Delta time in seconds
     */
    step(dt) {
        this.physicsWorld.stepSimulation(dt, GAME_CONFIG.physicsIterations);
    }

    /**
     * Get the physics world instance
     * @returns {Object} Ammo.js physics world
     */
    getWorld() {
        return this.physicsWorld;
    }

    /**
     * Create a rigid body with common setup
     * @param {Object} shape - Ammo.js collision shape
     * @param {number} mass - Mass of the body (0 for static)
     * @param {Object} transform - Ammo.js transform
     * @param {Object} properties - Body properties {friction, restitution, damping, activationState}
     * @returns {Object} Ammo.js rigid body
     */
    _createRigidBody(shape, mass, transform, properties = {}) {
        if (!this.physicsWorld) throw new Error('Physics world not initialized');

        shape.setMargin(PHYSICS_CONFIG.shapeMargin);

        const motionState = new Ammo.btDefaultMotionState(transform);
        const localInertia = new Ammo.btVector3(0.0, 0.0, 0.0);

        if (mass > 0) {
            shape.calculateLocalInertia(mass, localInertia);
        }

        const rbInfo = new Ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
        const body = new Ammo.btRigidBody(rbInfo);

        if (properties.friction !== undefined) body.setFriction(properties.friction);
        if (properties.restitution !== undefined) body.setRestitution(properties.restitution);
        if (properties.rollingFriction !== undefined) body.setRollingFriction(properties.rollingFriction);

        if (properties.linearDamping !== undefined || properties.angularDamping !== undefined) {
            body.setDamping(properties.linearDamping ?? 0, properties.angularDamping ?? 0);
        }

        if (properties.activationState !== undefined) {
            body.setActivationState(properties.activationState);
        }

        this.physicsWorld.addRigidBody(body);
        return body;
    }

    /**
     * Create a static box physics body (for ground, walls, etc.)
     * @param {number} width - Width of the box
     * @param {number} height - Height of the box
     * @param {number} depth - Depth of the box
     * @param {number} x - X position
     * @param {number} y - Y position
     * @param {number} z - Z position
     * @returns {Object} Ammo.js rigid body
     */
    createStaticBox(width, height, depth, x, y, z) {
        const shape = new Ammo.btBoxShape(new Ammo.btVector3(width / 2, height / 2, depth / 2));

        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(x, y, z));

        return this._createRigidBody(shape, 0, transform, {
            friction: PHYSICS_CONFIG.staticFriction,
            restitution: PHYSICS_CONFIG.staticRestitution,
        });
    }

    /**
     * Create a kinematic box physics body (for moving/tilting platforms)
     * @param {number} width - Width of the box
     * @param {number} height - Height of the box
     * @param {number} depth - Depth of the box
     * @param {number} x - X position
     * @param {number} y - Y position
     * @param {number} z - Z position
     * @returns {Object} Ammo.js rigid body
     */
    createKinematicBox(width, height, depth, x, y, z) {
        const shape = new Ammo.btBoxShape(new Ammo.btVector3(width / 2, height / 2, depth / 2));

        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(x, y, z));

        const body = this._createRigidBody(shape, 0, transform, {
            friction: PHYSICS_CONFIG.staticFriction,
            restitution: PHYSICS_CONFIG.staticRestitution,
        });

        body.setCollisionFlags(body.getCollisionFlags() | CF_KINEMATIC_OBJECT);
        body.setActivationState(DISABLE_DEACTIVATION);

        return body;
    }

    /**
     * Check if a point is inside a circular hole or goal
     * @param {number} x - X coordinate
     * @param {number} z - Z coordinate
     * @param {Array} cutouts - Array of circular cutout objects (holes and goal) with {x, z, size}
     * @returns {boolean} True if point is inside any cutout
     */
    _isPointInCutout(x, z, cutouts) {
        if (!cutouts) return false;
        for (const cutout of cutouts) {
            if (!cutout) continue;
            const radius = cutout.size / 2;
            const dx = x - cutout.x;
            const dz = z - cutout.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            if (distance < radius) {
                return true;
            }
        }
        return false;
    }

    /**
     * Add a triangle to mesh with automatic cleanup
     * @param {Object} mesh - Ammo.js triangle mesh
     * @param {number} x1 - First vertex X
     * @param {number} y1 - First vertex Y
     * @param {number} z1 - First vertex Z
     * @param {number} x2 - Second vertex X
     * @param {number} y2 - Second vertex Y
     * @param {number} z2 - Second vertex Z
     * @param {number} x3 - Third vertex X
     * @param {number} y3 - Third vertex Y
     * @param {number} z3 - Third vertex Z
     */
    _addTriangleToMesh(mesh, x1, y1, z1, x2, y2, z2, x3, y3, z3) {
        const v0 = new Ammo.btVector3(x1, y1, z1);
        const v1 = new Ammo.btVector3(x2, y2, z2);
        const v2 = new Ammo.btVector3(x3, y3, z3);
        mesh.addTriangle(v0, v1, v2, false);
        Ammo.destroy(v0);
        Ammo.destroy(v1);
        Ammo.destroy(v2);
    }

    /**
     * Add a quad (two triangles) to mesh if its center is not in a hole or goal
     * @param {Object} mesh - Ammo.js triangle mesh
     * @param {number} x1 - Quad corner X (min)
     * @param {number} z1 - Quad corner Z (min)
     * @param {number} x2 - Quad corner X (max)
     * @param {number} z2 - Quad corner Z (max)
     * @param {number} y - Y coordinate (height)
     * @param {Array} cutouts - Array of circular cutouts (holes and goal) to check against
     */
    _addQuadIfNotInHole(mesh, x1, z1, x2, z2, y, cutouts) {
        const quadCenterX = (x1 + x2) / 2;
        const quadCenterZ = (z1 + z2) / 2;

        if (this._isPointInCutout(quadCenterX, quadCenterZ, cutouts)) {
            return; // Skip this quad if center is in a hole or goal
        }

        // Add two triangles forming the quad
        this._addTriangleToMesh(mesh, x1, y, z1, x2, y, z1, x1, y, z2);
        this._addTriangleToMesh(mesh, x1, y, z2, x2, y, z1, x2, y, z2);
    }

    /**
     * Generate board surface (top or bottom) with holes and goal
     * @param {Object} mesh - Ammo.js triangle mesh
     * @param {number} y - Y coordinate (height)
     * @param {number} halfSize - Half the board size
     * @param {number} step - Step size between grid cells
     * @param {number} resolution - Grid resolution
     * @param {Array} cutouts - Array of circular cutouts (holes and goal)
     */
    _generateBoardSurface(mesh, y, halfSize, step, resolution, cutouts) {
        for (let i = 0; i < resolution; i++) {
            for (let j = 0; j < resolution; j++) {
                const x1 = -halfSize + i * step;
                const z1 = -halfSize + j * step;
                const x2 = x1 + step;
                const z2 = z1 + step;
                this._addQuadIfNotInHole(mesh, x1, z1, x2, z2, y, cutouts);
            }
        }
    }

    /**
     * Generate a single edge face of the board
     * @param {Object} mesh - Ammo.js triangle mesh
     * @param {number} edgePos - Position along the edge
     * @param {number} edgeCoord - Fixed coordinate of the edge
     * @param {string} edgeType - 'front', 'back', 'left', or 'right'
     * @param {number} halfThickness - Half the board thickness
     * @param {number} step - Step size
     */
    _generateEdgeFace(mesh, edgePos, edgeCoord, edgeType, halfThickness, step) {
        const nextPos = edgePos + step;

        switch (edgeType) {
            case 'front': // z = -edgeCoord
                this._addTriangleToMesh(mesh, edgePos, -halfThickness, -edgeCoord, nextPos, -halfThickness, -edgeCoord, edgePos, halfThickness, -edgeCoord);
                this._addTriangleToMesh(mesh, nextPos, -halfThickness, -edgeCoord, nextPos, halfThickness, -edgeCoord, edgePos, halfThickness, -edgeCoord);
                break;
            case 'back': // z = edgeCoord
                this._addTriangleToMesh(mesh, edgePos, -halfThickness, edgeCoord, edgePos, halfThickness, edgeCoord, nextPos, -halfThickness, edgeCoord);
                this._addTriangleToMesh(mesh, edgePos, halfThickness, edgeCoord, nextPos, halfThickness, edgeCoord, nextPos, -halfThickness, edgeCoord);
                break;
            case 'left': // x = -edgeCoord
                this._addTriangleToMesh(mesh, -edgeCoord, -halfThickness, edgePos, -edgeCoord, halfThickness, edgePos, -edgeCoord, -halfThickness, nextPos);
                this._addTriangleToMesh(mesh, -edgeCoord, halfThickness, edgePos, -edgeCoord, halfThickness, nextPos, -edgeCoord, -halfThickness, nextPos);
                break;
            case 'right': // x = edgeCoord
                this._addTriangleToMesh(mesh, edgeCoord, -halfThickness, edgePos, edgeCoord, -halfThickness, nextPos, edgeCoord, halfThickness, edgePos);
                this._addTriangleToMesh(mesh, edgeCoord, -halfThickness, nextPos, edgeCoord, halfThickness, nextPos, edgeCoord, halfThickness, edgePos);
                break;
        }
    }

    /**
     * Generate all four edge faces of the board
     * @param {Object} mesh - Ammo.js triangle mesh
     * @param {number} halfSize - Half the board size
     * @param {number} halfThickness - Half the board thickness
     * @param {number} step - Step size
     * @param {number} resolution - Grid resolution
     */
    _generateBoardEdges(mesh, halfSize, halfThickness, step, resolution) {
        for (let i = 0; i < resolution; i++) {
            const pos = -halfSize + i * step;
            this._generateEdgeFace(mesh, pos, halfSize, 'front', halfThickness, step);
            this._generateEdgeFace(mesh, pos, halfSize, 'back', halfThickness, step);
            this._generateEdgeFace(mesh, pos, halfSize, 'left', halfThickness, step);
            this._generateEdgeFace(mesh, pos, halfSize, 'right', halfThickness, step);
        }
    }

    /**
     * Create a kinematic board mesh with circular holes and goal
     * The goal is treated exactly like holes - as part of the board mesh cutouts
     * @param {number} boardSize - Size of the board (square)
     * @param {number} boardThickness - Thickness of the board
     * @param {number} boardY - Y position of board center
     * @param {Array} holes - Array of hole objects with {x, z, size} where size is the diameter
     * @param {Object} goal - Goal object with {x, z, size} where size is the diameter
     * @returns {Object} Ammo.js rigid body
     */
    createKinematicBoardMesh(boardSize, boardThickness, boardY, holes, goal) {
        const halfSize = boardSize / 2;
        const halfThickness = boardThickness / 2;
        const resolution = PHYSICS_CONFIG.boardMeshResolution;
        const step = boardSize / resolution;

        const triangleMesh = new Ammo.btTriangleMesh(true, false);

        // Combine holes and goal into a single array for mesh generation
        // Both are treated identically as circular cutouts in the board mesh
        const cutouts = [...holes];
        if (goal) {
            cutouts.push(goal);
        }

        // Generate top and bottom surfaces with holes and goal (both as cutouts)
        this._generateBoardSurface(triangleMesh, halfThickness, halfSize, step, resolution, cutouts);
        this._generateBoardSurface(triangleMesh, -halfThickness, halfSize, step, resolution, cutouts);

        // Generate edge faces (no holes on edges)
        this._generateBoardEdges(triangleMesh, halfSize, halfThickness, step, resolution);

        // Create collision shape and rigid body
        const shape = new Ammo.btBvhTriangleMeshShape(triangleMesh, true, true);
        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(0, boardY, 0));

        const body = this._createRigidBody(shape, 0, transform, {
            friction: PHYSICS_CONFIG.staticFriction,
            restitution: 0,
        });

        body.setCollisionFlags(body.getCollisionFlags() | CF_KINEMATIC_OBJECT);
        body.setActivationState(DISABLE_DEACTIVATION);

        return body;
    }

    /**
     * Create a dynamic sphere physics body (for ball)
     * @param {number} radius - Radius of the sphere
     * @param {number} mass - Mass of the sphere
     * @param {number} x - X position
     * @param {number} y - Y position
     * @param {number} z - Z position
     * @returns {Object} Ammo.js rigid body
     */
    createDynamicSphere(radius, mass, x, y, z) {
        const shape = new Ammo.btSphereShape(radius);

        shape.setMargin(0.01);
        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(x, y, z));

        const body = this._createRigidBody(shape, mass, transform, {
            friction: 0.1,
            restitution: 0.0,
            rollingFriction: 0.1,
            linearDamping: 0.4,
            angularDamping: 0.4,
        });

        body.setCcdMotionThreshold(1.0);
        body.setCcdSweptSphereRadius(radius);
        return body;
    }

    /**
     * Rotate a physics body around a pivot point
     * @param {Object} body - Ammo.js rigid body
     * @param {number} tiltX - Rotation around X axis (radians)
     * @param {number} tiltZ - Rotation around Z axis (radians)
     * @param {Object} pivot - Pivot point {x, y, z}
     * @param {Object} originalPosition - Optional original position {x, y, z}. If provided, calculates rotated position around pivot.
     */
    updateBodyRotationAroundPivot(body, tiltX, tiltZ, pivot, originalPosition = null) {
        if (!body || !Ammo) return;

        // Create rotation quaternion from Euler angles
        this._tmpQuat.setEulerZYX(-tiltZ, 0, -tiltX);

        // Calculate new position
        if (originalPosition) {
            // Object is offset from pivot - rotate the offset vector
            this._tmpVec.setValue(
                originalPosition.x - pivot.x,
                originalPosition.y - pivot.y,
                originalPosition.z - pivot.z
            );

            const qx = this._tmpQuat.x();
            const qy = this._tmpQuat.y();
            const qz = this._tmpQuat.z();
            const qw = this._tmpQuat.w();

            const vx = this._tmpVec.x();
            const vy = this._tmpVec.y();
            const vz = this._tmpVec.z();

            const crossX = qy * vz - qz * vy;
            const crossY = qz * vx - qx * vz;
            const crossZ = qx * vy - qy * vx;

            const rotatedX = vx + 2.0 * (qw * crossX + qy * crossZ - qz * crossY);
            const rotatedY = vy + 2.0 * (qw * crossY + qz * crossX - qx * crossZ);
            const rotatedZ = vz + 2.0 * (qw * crossZ + qx * crossY - qy * crossX);

            // Set new origin = pivot + rotated offset
            this._tmpVec.setValue(
                pivot.x + rotatedX,
                pivot.y + rotatedY,
                pivot.z + rotatedZ
            );
        } else {
            this._tmpVec.setValue(pivot.x, pivot.y, pivot.z);
        }

        // Update transform
        this._tmpTransform.setIdentity();
        this._tmpTransform.setOrigin(this._tmpVec);
        this._tmpTransform.setRotation(this._tmpQuat);

        // Apply to physics body
        const motionState = body.getMotionState();
        if (motionState) {
            motionState.setWorldTransform(this._tmpTransform);
        }
        body.setWorldTransform(this._tmpTransform);
    }

    /**
     * Used for holes - ball can pass through but we can detect when it enters
     * @param {number} width - Width of the trigger
     * @param {number} height - Height of the trigger
     * @param {number} depth - Depth of the trigger
     * @param {number} x - X position
     * @param {number} y - Y position
     * @param {number} z - Z position
     * @returns {Object} Ammo.js rigid body (kinematic trigger)
     */
    createKinematicTrigger(width, height, depth, x, y, z) {
        const shape = new Ammo.btBoxShape(new Ammo.btVector3(width / 2, height / 2, depth / 2));

        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(x, y, z));

        const body = this._createRigidBody(shape, 0, transform, {
            friction: PHYSICS_CONFIG.staticFriction,
            restitution: PHYSICS_CONFIG.staticRestitution,
        });

        body.setCollisionFlags((body.getCollisionFlags() & ~CF_STATIC_OBJECT) | CF_KINEMATIC_OBJECT | CF_NO_CONTACT_RESPONSE);
        body.setActivationState(DISABLE_DEACTIVATION);

        return body;
    }

    /**
     * Check if ball has fallen through (below threshold)
     * @param {Object} ballBody - Ball physics body
     * @param {number} thresholdY - Y threshold below which ball is considered fallen
     * @returns {boolean} True if ball has fallen
     */
    hasBallFallen(ballBody, thresholdY) {
        if (!ballBody) return false;
        const transform = ballBody.getWorldTransform();
        return transform.getOrigin().y() < thresholdY;
    }

    /**
     * Check if ball is inside a hole trigger
     * @param {Object} ballBody - Ball physics body
     * @param {Object} holeTriggerBody - Hole trigger physics body
     * @param {number} holeSize - Size of the hole
     * @returns {boolean} True if ball is inside the hole
     */
    isBallInHole(ballBody, holeTriggerBody, holeSize) {
        if (!ballBody || !holeTriggerBody) return false;

        const ballTransform = ballBody.getWorldTransform();
        const ballOrigin = ballTransform.getOrigin();
        const ballPos = {
            x: ballOrigin.x(),
            y: ballOrigin.y(),
            z: ballOrigin.z(),
        };

        const holeTransform = holeTriggerBody.getWorldTransform();
        const holeOrigin = holeTransform.getOrigin();
        const holePos = {
            x: holeOrigin.x(),
            y: holeOrigin.y(),
            z: holeOrigin.z(),
        };

        // Check if ball is within circular hole (distance check in XZ plane)
        const holeRadius = holeSize / 2;
        const halfHeight = PHYSICS_CONFIG.triggerHeight / 2;

        // Calculate distance from ball to hole center in XZ plane
        const dx = ballPos.x - holePos.x;
        const dz = ballPos.z - holePos.z;
        const distance = Math.sqrt(dx * dx + dz * dz);

        // Check if ball is within circular hole radius and at correct height
        return distance < holeRadius && Math.abs(ballPos.y - holePos.y) < halfHeight;
    }

    /**
     * Check if ball is inside the goal trigger
     * @param {Object} ballBody - Ball physics body
     * @param {Object} goalTriggerBody - Goal trigger physics body
     * @param {number} goalSize - Size of the goal
     * @returns {boolean} True if ball is inside the goal
     */
    isBallInGoal(ballBody, goalTriggerBody, goalSize) {
        if (!ballBody || !goalTriggerBody) return false;

        const ballTransform = ballBody.getWorldTransform();
        const ballOrigin = ballTransform.getOrigin();
        const ballPos = {
            x: ballOrigin.x(),
            y: ballOrigin.y(),
            z: ballOrigin.z(),
        };

        const goalTransform = goalTriggerBody.getWorldTransform();
        const goalOrigin = goalTransform.getOrigin();
        const goalPos = {
            x: goalOrigin.x(),
            y: goalOrigin.y(),
            z: goalOrigin.z(),
        };

        // Check if ball is within circular goal (distance check in XZ plane)
        const goalRadius = goalSize / 2;
        const halfHeight = PHYSICS_CONFIG.triggerHeight / 2;

        // Calculate distance from ball to goal center in XZ plane
        const dx = ballPos.x - goalPos.x;
        const dz = ballPos.z - goalPos.z;
        const distance = Math.sqrt(dx * dx + dz * dz);

        // Check if ball is within circular goal radius and at correct height
        return distance < goalRadius && Math.abs(ballPos.y - goalPos.y) < halfHeight;
    }

    /**
     * Reset ball to start position
     * @param {Object} ballBody - Ball physics body
     * @param {number} x - Start X position
     * @param {number} y - Start Y position
     * @param {number} z - Start Z position
     */
    resetBall(ballBody, x, y, z) {
        if (!ballBody) return;

        // Reset Velocity
        this._tmpVec.setValue(0, 0, 0);
        ballBody.setLinearVelocity(this._tmpVec);
        ballBody.setAngularVelocity(this._tmpVec);

        // Reset Position
        this._tmpTransform.setIdentity();
        this._tmpTransform.setOrigin(new Ammo.btVector3(x, y, z));

        // Reset Rotation
        this._tmpQuat.setValue(0, 0, 0, 1);
        this._tmpTransform.setRotation(this._tmpQuat);

        // Apply
        const ms = ballBody.getMotionState();
        if (ms) ms.setWorldTransform(this._tmpTransform);
        ballBody.setWorldTransform(this._tmpTransform);
        ballBody.activate();
    }

    /**
     * Reset the inner box (main board) physics body to its initial position and rotation
     * @param {Object} innerBoxBody - Inner box physics body
     * @param {number} boardY - Y position of the board center
     */
    resetInnerBox(innerBoxBody, boardY) {
        if (!innerBoxBody) return;
        this._tmpTransform.setIdentity();
        this._tmpTransform.setOrigin(new Ammo.btVector3(0, boardY, 0));
        this._tmpTransform.setRotation(new Ammo.btQuaternion(0, 0, 0, 1));
        const ms = innerBoxBody.getMotionState();
        if (ms) ms.setWorldTransform(this._tmpTransform);
        innerBoxBody.setWorldTransform(this._tmpTransform);
    }

    /**
     * Clean up physics resources
     */
    cleanup() {
        if (this.physicsWorld) {
            Ammo.destroy(this.physicsWorld);
            Ammo.destroy(this.solver);
            Ammo.destroy(this.broadphase);
            Ammo.destroy(this.dispatcher);
            Ammo.destroy(this.collisionConfiguration);

            // Destroy global temporary objects
            if (this._tmpTransform) Ammo.destroy(this._tmpTransform);
            if (this._tmpQuat) Ammo.destroy(this._tmpQuat);
            if (this._tmpVec) Ammo.destroy(this._tmpVec);

            // Reset all references
            this.physicsWorld = null;
            this.dispatcher = null;
            this.collisionConfiguration = null;
            this.broadphase = null;
            this.solver = null;
            this._tmpTransform = null;
            this._tmpQuat = null;
            this._tmpVec = null;
        }
    }
}

// Export singleton instance
export const physicsWorld = new PhysicsWorld();
