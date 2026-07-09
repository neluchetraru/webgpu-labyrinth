/**
 * WebGPU renderer setup and management
 * Handles device initialization, context configuration, and rendering
 */

let device = null;
let context = null;
let presentationFormat = null;

/**
 * Initialize WebGPU device and context
 * @param {HTMLCanvasElement} canvas - The canvas element to render to
 * @returns {Promise<Object>} Object containing device and context
 */
export async function initWebGPU(canvas) {
    // Check for WebGPU support
    if (!navigator.gpu) {
        throw new Error('WebGPU is not supported in this browser');
    }

    // Request adapter
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error('Failed to get WebGPU adapter');
    }

    // Request device
    device = await adapter.requestDevice();
    if (!device) {
        throw new Error('Failed to get WebGPU device');
    }

    // Get WebGPU context
    context = canvas.getContext('webgpu');
    if (!context) {
        throw new Error('Failed to get WebGPU context');
    }

    // Get preferred canvas format
    presentationFormat = navigator.gpu.getPreferredCanvasFormat();

    // Configure context
    context.configure({
        device: device,
        format: presentationFormat,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        alphaMode: 'premultiplied',
    });


    return {
        device: device,
        context: context,
        format: presentationFormat,
    };
}

/**
 * Get the WebGPU device
 * @returns {GPUDevice} The WebGPU device
 */
export function getDevice() {
    return device;
}

/**
 * Get the WebGPU context
 * @returns {GPUCanvasContext} The WebGPU context
 */
export function getContext() {
    return context;
}

/**
 * Get the presentation format
 * @returns {GPUTextureFormat} The texture format
 */
export function getPresentationFormat() {
    return presentationFormat;
}

/**
 * Create a render pass descriptor template
 * @returns {Object} Render pass descriptor
 */
export function createRenderPassDescriptor() {
    return {
        label: 'Main render pass',
        colorAttachments: [
            {
                view: null, // Will be set each frame
                clearValue: { r: 0.1, g: 0.1, b: 0.15, a: 1.0 },
                loadOp: 'clear',
                storeOp: 'store',
            },
        ],
        depthStencilAttachment: {
            view: null, // Will be set if depth buffer is created
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
        },
    };
}

