// Colors and material properties generated using AI.
export const GAME_CONFIG = {
    outerBoxSize: 30,
    outerBoxHeight: 8,

    // Inner game board dimensions
    innerBoxSize: 25,
    innerBoxThickness: 0.5,
    innerBoxElevation: 2,

    // Wall properties
    wallHeight: 1.5,
    wallThickness: 0.3,

    // Ball properties
    ballRadius: 0.5,
    ballMass: 20.0,
    ballStartOffset: 0.6, // Height above surface when starting

    // Goal properties
    goalSize: 2,
    goalHeight: 0.2,

    // Physics settings
    gravity: { x: 0, y: -9.81, z: 0 },
    physicsIterations: 10, // Solver iterations

    // Tilt controls
    tiltSpeed: 8,
    maxTilt: Math.PI / 6,

    // Ball reset threshold (Y position below which ball is reset)
    ballResetY: -3,

    // Game loop settings
    maxDeltaTime: 0.1, // Maximum delta time to prevent large jumps

    // Colors - vibrant and fun palette
    colors: {
        outerWall: [0.2, 0.22, 0.28],
        floor: [0.1, 0.1, 0.12],
        innerBox: [0.85, 0.72, 0.55],
        wall: [0.45, 0.25, 0.15],
        goal: [0.2, 0.9, 0.3],
        ball: [0.9, 0.15, 0.15],
        hole: [0.05, 0.05, 0.05],
    },
};

export const PHYSICS_CONFIG = {
    // Collision shape settings
    shapeMargin: 0.01,

    // Static body properties
    staticFriction: 0.4,
    staticRestitution: 0.0,
    rollingFriction: 0.03,

    // Dynamic body properties
    dynamicFriction: 0.6,
    dynamicRestitution: 0.0,
    linearDamping: 0.1,
    angularDamping: 0.1,

    // Sensor/trigger properties
    triggerHeight: 0.5,

    // Mesh generation settings
    boardMeshResolution: 50, // Grid resolution for board mesh (higher = smoother holes, more triangles)

    // Bullet Physics collision flags
    CF_STATIC_OBJECT: 1,
    CF_KINEMATIC_OBJECT: 2,
    CF_NO_CONTACT_RESPONSE: 4,
    DISABLE_DEACTIVATION: 4,
};

export const INPUT_CONFIG = {
    keyboardSpeed: 0.001,
    keyMappings: {
        left: ['ArrowLeft', 'a'],
        right: ['ArrowRight', 'd'],
        up: ['ArrowUp', 'w'],
        down: ['ArrowDown', 's'],
        rotateUp: ['q'],
        rotateDown: ['e'],
    },
};

export const RENDERING_CONFIG = {
    uniformBufferSize: 304, // 3 mat4x4f (192 bytes) + 6 vec3f @size(16) (96 bytes) + 1 f32 padded (16 bytes) = 304 bytes
    uniformDataSize: 76, // Number of floats in uniform buffer (304 bytes / 4)
    defaultMaterialColor: [0.4, 0.8, 0.9],
};

export const LIGHTING_CONFIG = {
    // Light properties
    lightDirection: [1.5, -3.0, 1.5],
    lightColor: [1.0, 0.99, 0.95],
    ambientColor: [0.15, 0.15, 0.25],

    // Material properties for different objects    
    materials: {
        innerBox: {
            diffuse: [0.9, 0.8, 0.6],
            specular: [0.2, 0.2, 0.2],
            shininess: 30.0,
        },

        wall: {
            diffuse: [0.4, 0.25, 0.15],
            specular: [0.1, 0.1, 0.1],
            shininess: 10.0,
        },

        outerWall: {
            diffuse: [0.2, 0.22, 0.28],
            specular: [0.05, 0.05, 0.05],
            shininess: 5.0,
        },

        ball: {
            diffuse: [0.8, 0.1, 0.1],
            specular: [1.0, 0.8, 0.8],
            shininess: 80.0,
        },

        goal: {
            diffuse: [0.1, 0.7, 0.2],
            specular: [0.5, 0.5, 0.5],
            shininess: 0.0,
        },

        // HOLES (Pitch Black)
        hole: {
            diffuse: [0.0, 0.0, 0.0],
            specular: [0.0, 0.0, 0.0],
            shininess: 1.0,
        },

        default: {
            diffuse: [0.5, 0.5, 0.5],
            specular: [0.5, 0.5, 0.5],
            shininess: 32.0,
        },
    },
};

export const CAMERA_CONFIG = {
    defaultEye: [0, 20, 30],
    defaultLookat: [0, 0, 0],
    defaultUp: [0, 1, 0],
    defaultFov: 60,
    near: 0.1,
    far: 100,
};

export const CAMERA_CONTROLS_CONFIG = {
    // Orbit controls
    orbitSpeed: 0.05, // Sensitivity for orbit rotation
    minPolarAngle: 0.1, // Minimum vertical angle (radians)
    maxPolarAngle: Math.PI - 0.1, // Maximum vertical angle (radians)

    // Pan controls
    panSpeed: 0.05, // Sensitivity for panning

    // Zoom controls
    zoomSpeed: 0.1, // Sensitivity for zooming
    minDistance: 5, // Minimum distance from target
    maxDistance: 80, // Maximum distance from target

    // Mouse button mappings
    orbitButton: 0, // Left mouse button
    panButton: 2, // Right mouse button
    panModifier: 'shift', // Shift + left mouse for pan
};
