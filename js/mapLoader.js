/**
 * Map loader for loading labyrinth maps from JSON files
 */

import { GAME_CONFIG } from './config.js';

/**
 * Load a map from a JSON file
 * @param {string} mapPath - Path to the map JSON file
 * @returns {Promise<Object>} Map data object
 */
export async function loadMap(mapPath) {
    try {
        const response = await fetch(mapPath);
        if (!response.ok) {
            throw new Error(`Failed to load map: ${response.statusText}`);
        }
        const mapData = await response.json();
        return validateAndNormalizeMap(mapData);
    } catch (error) {
        console.error(`Error loading map from ${mapPath}:`, error);
        throw error;
    }
}

/**
 * Validate and normalize map data
 * @param {Object} mapData - Raw map data from JSON
 * @returns {Object} Normalized map data
 */
function validateAndNormalizeMap(mapData) {
    // Set defaults
    const normalized = {
        boardSize: mapData.boardSize || GAME_CONFIG.innerBoxSize,
        cellSize: mapData.cellSize || 2,
        walls: mapData.walls || [],
        holes: mapData.holes || [],
        start: mapData.start || { x: 0, z: 0 },
        goal: mapData.goal || { x: 0, z: 0, size: 1.2 },
    };

    // Validate walls
    if (!Array.isArray(normalized.walls)) {
        throw new Error('Map walls must be an array');
    }

    // Validate holes
    if (!Array.isArray(normalized.holes)) {
        throw new Error('Map holes must be an array');
    }

    // Validate start and goal positions
    if (typeof normalized.start.x !== 'number' || typeof normalized.start.z !== 'number') {
        throw new Error('Map start position must have numeric x and z coordinates');
    }

    if (typeof normalized.goal.x !== 'number' || typeof normalized.goal.z !== 'number') {
        throw new Error('Map goal position must have numeric x and z coordinates');
    }

    return normalized;
}

/**
 * Create a default map (fallback if map loading fails)
 * @returns {Object} Default map data
 */
export function createDefaultMap() {
    const boardHalfSize = GAME_CONFIG.innerBoxSize / 2;
    const cellSize = 2;

    return {
        boardSize: GAME_CONFIG.innerBoxSize,
        cellSize: cellSize,
        walls: [
            { x: -boardHalfSize + cellSize, z: -boardHalfSize, length: cellSize * 2, dir: 'x' },
            { x: boardHalfSize - cellSize, z: boardHalfSize, length: cellSize * 2, dir: 'x' },
            { x: -boardHalfSize, z: -boardHalfSize + cellSize, length: cellSize * 2, dir: 'z' },
            { x: boardHalfSize, z: boardHalfSize - cellSize, length: cellSize * 2, dir: 'z' },
            { x: 0, z: -cellSize, length: cellSize, dir: 'x' },
            { x: cellSize, z: 0, length: cellSize, dir: 'z' },
            { x: -cellSize, z: cellSize, length: cellSize, dir: 'x' },
        ],
        holes: [],
        start: { x: -boardHalfSize + 2, z: -boardHalfSize + 2 },
        goal: { x: boardHalfSize - 2, z: boardHalfSize - 2 },
    };
}
