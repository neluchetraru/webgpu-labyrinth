import { add, flatten, lookAt, mat4, mult, normalize, perspective, scalem, translate, vec3, sizeof, ortho } from '../libs/MV.js';
import { sqr_norm } from '../libs/utils.js';
import { CAMERA_CONFIG, RENDERING_CONFIG, LIGHTING_CONFIG } from './config.js';
import { physicsWorld } from './physics.js';
import { createRenderPassDescriptor, getContext, getDevice, getPresentationFormat } from './renderer.js';

/**
 * Scene management class
 * Handles rendering, objects, camera, and WebGPU resources
 */
class Scene {
    constructor() {
        this.device = null;
        this.context = null;
        this.objects = [];
        this.camera = {
            eye: vec3(...CAMERA_CONFIG.defaultEye),
            lookat: vec3(...CAMERA_CONFIG.defaultLookat),
            up: vec3(...CAMERA_CONFIG.defaultUp),
            fov: CAMERA_CONFIG.defaultFov,
            near: CAMERA_CONFIG.near,
            far: CAMERA_CONFIG.far,
        };

        this.projectionMatrix = null;
        this.viewMatrix = null;
        this.mvpMatrix = null;

        // Depth buffer
        this.depthTexture = null;
        this.depthTextureView = null;

        // Render pipeline
        this.renderPipeline = null;
        this.bindGroupLayout = null;

        // Shadow mapping resources
        this.shadowMap = null;
        this.shadowDepthTexture = null;
        this.shadowDepthPipeline = null;
        this.shadowDepthBindGroupLayout = null;
        this.shadowMapSize = 1024;

        // Default white texture for objects without textures
        this.defaultTexture = null;
        this.defaultSampler = null;

        // Screen-space transform matrix (for WebGPU depth range [0,1])
        this.M_st = mat4(
            1.0, 0.0, 0.0, 0.0,
            0.0, 1.0, 0.0, 0.0,
            0.0, 0.0, 0.5, 0.5,
            0.0, 0.0, 0.0, 1.0,
        );
    }

    /**
     * Initialize the scene
     * @param {HTMLCanvasElement} canvas - Canvas element
     */
    async init(canvas) {
        this.device = getDevice();
        this.context = getContext();

        if (!this.device || !this.context) {
            throw new Error('WebGPU not initialized. Call initWebGPU first.');
        }

        const w = canvas.width;
        const h = canvas.height;
        const aspect = w / h;

        // Create depth buffer
        this.createDepthBuffer(w, h);

        // Create shadow map texture
        this.shadowMap = this.device.createTexture({
            size: [this.shadowMapSize, this.shadowMapSize],
            format: 'rgba32float',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
        });

        // Create shadow depth texture
        this.shadowDepthTexture = this.device.createTexture({
            size: [this.shadowMapSize, this.shadowMapSize],
            format: 'depth24plus',
            usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });

        // Setup camera matrices
        this.updateProjectionMatrix(aspect);
        this.updateViewMatrix();

        // Create default white texture and sampler
        this.createDefaultTexture();

        // Create shadow depth shader module
        const shadowDepthShaderModule = this.createShadowDepthShaderModule();

        // Create shadow depth bind group layout
        this.shadowDepthBindGroupLayout = this.device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                    buffer: {},
                },
            ],
        });

        // Create shadow depth pipeline
        this.shadowDepthPipeline = this.device.createRenderPipeline({
            label: 'Shadow depth pipeline',
            layout: this.device.createPipelineLayout({
                bindGroupLayouts: [this.shadowDepthBindGroupLayout],
            }),
            vertex: {
                module: shadowDepthShaderModule,
                entryPoint: 'main_vs_depth',
                buffers: [
                    {
                        arrayStride: 8 * 4, // 3 floats position + 3 floats normal (normal not used in shadow pass)
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: 'float32x3',
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module: shadowDepthShaderModule,
                entryPoint: 'main_fs_depth',
                targets: [
                    {
                        format: 'rgba32float', // Output depth to shadow map
                    },
                ],
            },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less',
            },
            primitive: {
                topology: 'triangle-list',
                cullMode: 'back',
            },
        });

        // Create shader module
        const shaderModule = this.createShaderModule();

        // Create bind group layout (with shadow map, texture, and sampler)
        this.bindGroupLayout = this.device.createBindGroupLayout({
            entries: [
                {
                    binding: 0,
                    visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
                    buffer: {},
                },
                {
                    binding: 1,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {
                        sampleType: 'unfilterable-float', // rgba32float is not filterable
                    },
                },
                {
                    binding: 2,
                    visibility: GPUShaderStage.FRAGMENT,
                    texture: {
                        sampleType: 'float',
                    },
                },
                {
                    binding: 3,
                    visibility: GPUShaderStage.FRAGMENT,
                    sampler: {},
                },
            ],
        });

        // Create render pipeline
        this.renderPipeline = this.device.createRenderPipeline({
            label: 'Scene render pipeline',
            layout: this.device.createPipelineLayout({
                bindGroupLayouts: [this.bindGroupLayout],
            }),
            vertex: {
                module: shaderModule,
                entryPoint: 'main_vs',
                buffers: [
                    {
                        arrayStride: 8 * 4, // 3 floats position + 3 floats normal + 2 floats texCoord
                        attributes: [
                            {
                                shaderLocation: 0,
                                offset: 0,
                                format: 'float32x3',
                            },
                            {
                                shaderLocation: 1,
                                offset: 3 * 4,
                                format: 'float32x3',
                            },
                            {
                                shaderLocation: 2,
                                offset: 6 * 4,
                                format: 'float32x2',
                            },
                        ],
                    },
                ],
            },
            fragment: {
                module: shaderModule,
                entryPoint: 'main_fs',
                targets: [
                    {
                        format: getPresentationFormat(),
                    },
                ],
            },
            depthStencil: {
                format: 'depth24plus',
                depthWriteEnabled: true,
                depthCompare: 'less',
            },
            primitive: {
                topology: 'triangle-list',
                cullMode: 'back',
            },
        });
    }

    /**
     * Create default white texture for objects without textures
     */
    createDefaultTexture() {
        const whiteTexels = new Uint8Array([255, 255, 255, 255]);
        this.defaultTexture = this.device.createTexture({
            format: 'rgba8unorm',
            size: [1, 1, 1],
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        });

        this.defaultSampler = this.device.createSampler({
            addressModeU: 'repeat',
            addressModeV: 'repeat',
            minFilter: 'linear',
            magFilter: 'linear',
        });

        this.device.queue.writeTexture(
            { texture: this.defaultTexture },
            whiteTexels,
            { bytesPerRow: 4 },
            { width: 1, height: 1 }
        );
    }

    /**
     * Load texture from image file
     * @param {string} url - URL to the texture image
     * @returns {Promise<Object>} Object with texture and sampler
     */
    async loadTexture(url) {
        const response = await fetch(url);
        const blob = await response.blob();
        const img = await createImageBitmap(blob, { colorSpaceConversion: 'none' });

        const texture = this.device.createTexture({
            size: [img.width, img.height],
            format: 'rgba8unorm',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
        });

        const sampler = this.device.createSampler({
            addressModeU: 'repeat',
            addressModeV: 'repeat',
            minFilter: 'linear',
            magFilter: 'linear',
            mipmapFilter: 'linear',
        });

        this.device.queue.copyExternalImageToTexture(
            { source: img, flipY: false },
            { texture: texture },
            { width: img.width, height: img.height }
        );

        return { texture, sampler };
    }

    /**
     * Create depth buffer for depth testing
     */
    createDepthBuffer(width, height) {
        this.depthTexture = this.device.createTexture({
            size: [width, height],
            format: 'depth24plus',
            usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
        this.depthTextureView = this.depthTexture.createView();
    }

    /**
     * Update depth buffer on resize
     */
    resizeDepthBuffer(width, height) {
        if (this.depthTexture) {
            this.depthTexture.destroy();
        }
        this.createDepthBuffer(width, height);
    }

    /**
     * Create shadow depth shader module - for generating shadow map from light's point of view
     */
    createShadowDepthShaderModule() {
        return this.device.createShaderModule({
            code: `
            struct Uniforms {
                lightViewProj: mat4x4f,
                model: mat4x4f,
            };

            @group(0) @binding(0)
            var<uniform> uniforms: Uniforms;

            @vertex
            fn main_vs_depth(@location(0) inPos: vec3f) -> @builtin(position) vec4f {
                // Transform vertex: position = lightViewProj * model * inPos
                return uniforms.lightViewProj * uniforms.model * vec4f(inPos, 1.0);
            }

            @fragment
            fn main_fs_depth(@builtin(position) fragcoord: vec4f) -> @location(0) vec4f {
                // Output the Z-coordinate (depth) as grayscale
                return vec4f(vec3f(fragcoord.z), 1.0);
            }
        `,
        });
    }

    /**
     * Create shader module - Phong lighting shader with shadow mapping
     */
    createShaderModule() {
        return this.device.createShaderModule({
            code: `
      struct Uniforms {
        mvp: mat4x4f,
        model: mat4x4f,
        lightViewProj: mat4x4f,
        @size(16) materialColor: vec3f,
        @size(16) specularColor: vec3f,
        @size(16) lightDir: vec3f,
        @size(16) lightColor: vec3f,
        @size(16) ambientColor: vec3f,
        viewPos: vec3f,
        shininess: f32,
      };

      struct VertexOutput {
        @builtin(position) position: vec4f,
        @location(0) @interpolate(perspective, sample) worldPos: vec3f,
        @location(1) @interpolate(perspective, sample) normal: vec3f,
        @location(2) @interpolate(perspective, sample) texCoord: vec2f,
      };

      @group(0) @binding(0)
      var<uniform> uniforms: Uniforms;

      @group(0) @binding(1)
      var shadowMap: texture_2d<f32>;

      @group(0) @binding(2)
      var objectTexture: texture_2d<f32>;

      @group(0) @binding(3)
      var textureSampler: sampler;

      @vertex
      fn main_vs(@location(0) inPos: vec3f, @location(1) inNormal: vec3f, @location(2) inTexCoord: vec2f) -> VertexOutput {
        var output: VertexOutput;
        let worldPos4 = uniforms.model * vec4f(inPos, 1.0);
        output.worldPos = worldPos4.xyz;
        output.normal = normalize((uniforms.model * vec4f(inNormal, 0.0)).xyz);
        output.texCoord = inTexCoord;
        // Transform position to clip space
        output.position = uniforms.mvp * vec4f(inPos, 1.0);
        return output;
      }

      @fragment
      fn main_fs(input: VertexOutput) -> @location(0) vec4f {
        // Calculate shadow coordinates
        // Transform world position to light clip space: p_clip,l = P_l * V_l * p_world
        let p_clip_l = uniforms.lightViewProj * vec4f(input.worldPos, 1.0);
        
        // Perform perspective divide and map to [0, 1] range (NDC to UV)
        let ndc = p_clip_l.xyz / p_clip_l.w;

        let shadowCoords = vec3f(
            ndc.x * 0.5 + 0.5,
            -ndc.y * 0.5 + 0.5,  // WebGPU Y-flip
            ndc.z
        );
        let N = normalize(input.normal);
        let L = normalize(-uniforms.lightDir); // Vector TO light (negate direction FROM to get direction TO)
        let V = normalize(uniforms.viewPos - input.worldPos);  // Vector TO camera
        // Shadow test: check if fragment is in shadow
        var shadowFactor = 1.0;
        if (shadowCoords.x > 0.0 && shadowCoords.x < 1.0 && 
            shadowCoords.y > 0.0 && shadowCoords.y < 1.0 &&
            shadowCoords.z > 0.0 && shadowCoords.z < 1.0) {
            let shadowMapSize = 1024.0;
            let closestDepth = textureLoad(shadowMap, vec2u(shadowCoords.xy * vec2f(shadowMapSize, shadowMapSize)), 0).r;
            let currentDepth = shadowCoords.z;
            let bias = 0.001;

            // Check if fragment is in shadow (with bias to prevent acne)
            if (closestDepth < currentDepth - bias) {
                shadowFactor = 0.5; // In shadow: dark but not pitch black
            }
        }


        let texColor = textureSample(objectTexture, textureSampler, input.texCoord);
        let baseColor = texColor.rgb * uniforms.materialColor;
       
        let R = reflect(-L, N); 
       
        let ambient = uniforms.ambientColor * baseColor;
        let diffStrength = max(dot(N, L), 0.0);
        let diffuse = diffStrength * uniforms.lightColor * baseColor;

        let specStrength = pow(max(dot(V, R), 0.0), uniforms.shininess);
        let specular = specStrength * uniforms.specularColor * uniforms.lightColor;
        
        let litColor = ambient + shadowFactor * (diffuse + specular);

        return vec4f(litColor, 1.0);
      }
    `,
        });
    }

    /**
     * Update projection matrix
     */
    updateProjectionMatrix(aspect) {
        this.projectionMatrix = perspective(this.camera.fov, aspect, this.camera.near, this.camera.far);
    }

    /**
     * Update view matrix
     */
    updateViewMatrix() {
        this.viewMatrix = lookAt(this.camera.eye, this.camera.lookat, this.camera.up);
    }

    /**
     * Update MVP matrix
     * @param {Array} modelMatrix - Model transformation matrix (optional)
     */
    updateMVPMatrix(modelMatrix = null) {
        const model = modelMatrix || mat4();
        this.mvpMatrix = mult(this.M_st, mult(this.projectionMatrix, mult(this.viewMatrix, model)));
    }

    /**
     * Add an object to the scene
     * @param {Object} object - Object with geometry and optional physics body
     */
    addObject(object) {
        if (!object.vertexBuffer) {
            throw new Error('Object must have a vertexBuffer');
        }

        // Create default model matrix if not provided
        if (!object.modelMatrix) {
            object.modelMatrix = mat4();
        }

        // Use color as material color if provided
        if (object.color) {
            object.materialColor = object.color;
        }
        if (!object.materialColor) {
            object.materialColor = RENDERING_CONFIG.defaultMaterialColor;
        }

        // Set material properties (for lighting)
        if (!object.material) {
            object.material = {
                diffuse: object.materialColor || RENDERING_CONFIG.defaultMaterialColor,
                specular: LIGHTING_CONFIG.materials.default.specular,
                shininess: LIGHTING_CONFIG.materials.default.shininess,
            };
        }

        // Create uniform buffer for this object
        object.uniformBuffer = this.device.createBuffer({
            size: RENDERING_CONFIG.uniformBufferSize,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        // Create shadow depth uniform buffer for this object
        object.shadowDepthUniformBuffer = this.device.createBuffer({
            size: sizeof['mat4'] * 2, // lightViewProj (64) + model (64)
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
        });

        // Create shadow depth bind group for this object
        object.shadowDepthBindGroup = this.device.createBindGroup({
            layout: this.shadowDepthBindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: { buffer: object.shadowDepthUniformBuffer },
                },
            ],
        });

        // Create or update bind group (with shadow map, texture, and sampler)
        // Recreate if bind group doesn't exist or if texture/sampler changed
        const texture = object.texture || this.defaultTexture;
        const sampler = object.sampler || this.defaultSampler;
        const needsUpdate = !object.bindGroup ||
            object._lastTexture !== texture ||
            object._lastSampler !== sampler;

        if (needsUpdate) {
            object.bindGroup = this.device.createBindGroup({
                layout: this.bindGroupLayout,
                entries: [
                    {
                        binding: 0,
                        resource: {
                            buffer: object.uniformBuffer,
                        },
                    },
                    {
                        binding: 1,
                        resource: this.shadowMap.createView(),
                    },
                    {
                        binding: 2,
                        resource: texture.createView(),
                    },
                    {
                        binding: 3,
                        resource: sampler,
                    },
                ],
            });
            object._lastTexture = texture;
            object._lastSampler = sampler;
        }

        this.objects.push(object);
        return object;
    }

    /**
     * Update bind group for an object (call this when texture/sampler changes)
     * @param {Object} object - Object to update bind group for
     */
    updateObjectBindGroup(object) {
        if (!object.uniformBuffer || !this.device) {
            return; // Object not ready or scene not initialized
        }

        const texture = object.texture || this.defaultTexture;
        const sampler = object.sampler || this.defaultSampler;

        // Always recreate bind group when this method is called
        object.bindGroup = this.device.createBindGroup({
            layout: this.bindGroupLayout,
            entries: [
                {
                    binding: 0,
                    resource: {
                        buffer: object.uniformBuffer,
                    },
                },
                {
                    binding: 1,
                    resource: this.shadowMap.createView(),
                },
                {
                    binding: 2,
                    resource: texture.createView(),
                },
                {
                    binding: 3,
                    resource: sampler,
                },
            ],
        });
        object._lastTexture = texture;
        object._lastSampler = sampler;
    }

    /**
     * Helper: Create vertex and index buffers from data
     * @param {Float32Array} vertexData - Vertex data (positions + normals)
     * @param {Uint32Array} indices - Index data
     * @returns {Object} Object with vertexBuffer, indexBuffer, and vertexCount
     */
    createBuffersFromData(vertexData, indices) {
        const vertexBuffer = this.device.createBuffer({
            size: vertexData.byteLength,
            usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
        });
        this.device.queue.writeBuffer(vertexBuffer, 0, vertexData);

        const indexBuffer = this.device.createBuffer({
            size: indices.byteLength,
            usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST,
        });
        this.device.queue.writeBuffer(indexBuffer, 0, indices);

        return {
            vertexBuffer,
            indexBuffer,
            vertexCount: indices.length,
        };
    }

    /**
     * Generate vertices for a circle at a given height
     * @param {number} radius - Radius of the circle
     * @param {number} y - Y coordinate (height)
     * @param {number} segments - Number of segments
     * @returns {Array} Array of vec3 positions
     */
    generateCircleVertices(radius, y, segments) {
        const vertices = [];
        for (let i = 0; i <= segments; i++) {
            const angle = (i / segments) * Math.PI * 2;
            vertices.push(vec3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
        }
        return vertices;
    }

    /**
     * Generate indices for a circular face (fan from center)
     * @param {number} centerIndex - Index of center vertex
     * @param {number} startIndex - Starting index of circle vertices
     * @param {number} segments - Number of segments
     * @param {boolean} reversed - If true, reverse winding order
     * @returns {Array} Array of indices
     */
    generateFanIndices(centerIndex, startIndex, segments, reversed = false) {
        const indices = [];
        for (let i = 0; i < segments; i++) {
            const current = startIndex + i * 2;
            const next = startIndex + ((i + 1) % (segments + 1)) * 2;
            if (reversed) {
                indices.push(centerIndex, next, current);
            } else {
                indices.push(centerIndex, current, next);
            }
        }
        return indices;
    }

    /**
     * Generate indices for cylinder side faces
     * @param {number} topStartIndex - Starting index of top circle vertices
     * @param {number} bottomStartIndex - Starting index of bottom circle vertices
     * @param {number} segments - Number of segments
     * @returns {Array} Array of indices
     */
    generateSideIndices(topStartIndex, bottomStartIndex, segments) {
        const indices = [];
        for (let i = 0; i < segments; i++) {
            const topCurrent = topStartIndex + i * 2;
            const topNext = topStartIndex + ((i + 1) % (segments + 1)) * 2;
            const bottomCurrent = bottomStartIndex + i * 2;
            const bottomNext = bottomStartIndex + ((i + 1) % (segments + 1)) * 2;

            // Two triangles per quad
            indices.push(topCurrent, bottomCurrent, topNext);
            indices.push(bottomCurrent, bottomNext, topNext);
        }
        return indices;
    }

    /**
     * Create vertex array with positions, normals, and texture coordinates from positions array
     * @param {Array} positions - Array of vec3 positions
     * @param {Function} normalFn - Function to calculate normal: (index, position) => vec3
     * @param {Function} texCoordFn - Optional function to calculate texture coordinates: (index, position) => vec2, defaults to (0,0)
     * @returns {Float32Array} Vertex data array (8 floats per vertex: pos + normal + texCoord)
     */
    createVertexArrayWithNormals(positions, normalFn, texCoordFn = null) {
        const vertexArray = new Float32Array(positions.length * 8);
        for (let i = 0; i < positions.length; i++) {
            const pos = positions[i];
            const normal = normalFn(i, pos);
            const texCoord = texCoordFn ? texCoordFn(i, pos) : [0.0, 0.0];

            // Position
            vertexArray[i * 8 + 0] = pos[0];
            vertexArray[i * 8 + 1] = pos[1];
            vertexArray[i * 8 + 2] = pos[2];

            // Normal
            vertexArray[i * 8 + 3] = normal[0];
            vertexArray[i * 8 + 4] = normal[1];
            vertexArray[i * 8 + 5] = normal[2];

            // Texture coordinates
            vertexArray[i * 8 + 6] = texCoord[0];
            vertexArray[i * 8 + 7] = texCoord[1];
        }
        return vertexArray;
    }

    /**
     * Create a simple cube mesh
     * @param {number} size - Size of the cube
     * @returns {Object} Object with vertex and index buffers
     */
    createCube(size = 1.0) {
        const s = size / 2;

        // Vertices with positions, normals, and texture coordinates (position + normal + texCoord = 8 floats per vertex)
        // Each face has 4 vertices, each vertex appears in 3 faces with different normals
        const vertexData = new Float32Array([
            // Front face (z = s, normal = 0,0,1)
            -s, -s, s, 0, 0, 1, 0, 0,  // 0
            s, -s, s, 0, 0, 1, 1, 0,   // 1
            s, s, s, 0, 0, 1, 1, 1,    // 2
            -s, s, s, 0, 0, 1, 0, 1,   // 3
            // Back face (z = -s, normal = 0,0,-1)
            s, -s, -s, 0, 0, -1, 0, 0, // 4
            -s, -s, -s, 0, 0, -1, 1, 0, // 5
            -s, s, -s, 0, 0, -1, 1, 1,  // 6
            s, s, -s, 0, 0, -1, 0, 1,   // 7
            // Top face (y = s, normal = 0,1,0)
            -s, s, s, 0, 1, 0, 0, 0,   // 8
            s, s, s, 0, 1, 0, 1, 0,    // 9
            s, s, -s, 0, 1, 0, 1, 1,   // 10
            -s, s, -s, 0, 1, 0, 0, 1,  // 11
            // Bottom face (y = -s, normal = 0,-1,0)
            -s, -s, -s, 0, -1, 0, 0, 0, // 12
            s, -s, -s, 0, -1, 0, 1, 0,  // 13
            s, -s, s, 0, -1, 0, 1, 1,   // 14
            -s, -s, s, 0, -1, 0, 0, 1,  // 15
            // Right face (x = s, normal = 1,0,0)
            s, -s, s, 1, 0, 0, 0, 0,    // 16
            s, -s, -s, 1, 0, 0, 1, 0,   // 17
            s, s, -s, 1, 0, 0, 1, 1,    // 18
            s, s, s, 1, 0, 0, 0, 1,     // 19
            // Left face (x = -s, normal = -1,0,0)
            -s, -s, -s, -1, 0, 0, 0, 0, // 20
            -s, -s, s, -1, 0, 0, 1, 0,  // 21
            -s, s, s, -1, 0, 0, 1, 1,   // 22
            -s, s, -s, -1, 0, 0, 0, 1,  // 23
        ]);

        const indices = new Uint32Array([
            // Front face
            0, 1, 2, 0, 2, 3,
            // Back face
            4, 5, 6, 4, 6, 7,
            // Top face
            8, 9, 10, 8, 10, 11,
            // Bottom face
            12, 13, 14, 12, 14, 15,
            // Right face
            16, 17, 18, 16, 18, 19,
            // Left face
            20, 21, 22, 20, 22, 23,
        ]);

        return this.createBuffersFromData(vertexData, indices);
    }

    /**
     * Subdivide sphere by splitting triangles
     * @param {Array} positions - Array of vec3 positions (will be mutated)
     * @param {Uint32Array} indices - Index array
     * @returns {Uint32Array} New indices after subdivision
     */
    subdivideSphere(positions, indices) {
        const triangles = indices.length / 3;
        const newIndices = [];
        const midpointCache = new Map();

        const getMidpointIndex = (i0, i1) => {
            // Always order the pair the same way for cache lookup
            const key = i0 < i1 ? `${i0}_${i1}` : `${i1}_${i0}`;
            if (midpointCache.has(key)) {
                return midpointCache.get(key);
            }
            const v0 = positions[i0];
            const v1 = positions[i1];
            const mid = normalize(add(v0, v1));
            const idx = positions.length;
            positions.push(mid);
            midpointCache.set(key, idx);
            return idx;
        };

        for (let i = 0; i < triangles; ++i) {
            const i0 = indices[i * 3];
            const i1 = indices[i * 3 + 1];
            const i2 = indices[i * 3 + 2];

            const a = getMidpointIndex(i0, i1);
            const b = getMidpointIndex(i1, i2);
            const c = getMidpointIndex(i2, i0);

            // Split triangle into 4 triangles
            newIndices.push(i0, a, c);
            newIndices.push(a, i1, b);
            newIndices.push(c, b, i2);
            newIndices.push(a, b, c);
        }
        return new Uint32Array(newIndices);
    }

    /**
     * Create a sphere mesh (approximated with icosahedron subdivision)
     * @param {number} radius - Radius of the sphere
     * @param {number} subdivisions - Number of subdivisions (0 = icosahedron, 1-3 recommended)
     * @returns {Object} Object with vertex and index buffers
     */
    createSphere(radius = 1.0, subdivisions = 2) {
        // Start with icosahedron (12 vertices, 20 faces)
        const t = (1.0 + Math.sqrt(5.0)) / 2.0;
        const positions = [
            vec3(-1, t, 0), vec3(1, t, 0), vec3(-1, -t, 0), vec3(1, -t, 0),
            vec3(0, -1, t), vec3(0, 1, t), vec3(0, -1, -t), vec3(0, 1, -t),
            vec3(t, 0, -1), vec3(t, 0, 1), vec3(-t, 0, -1), vec3(-t, 0, 1),
        ];

        // Normalize to unit sphere
        for (let i = 0; i < positions.length; i++) {
            positions[i] = normalize(positions[i]);
        }

        let indices = new Uint32Array([
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11,
            1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9,
            4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1,
        ]);

        // Apply subdivisions
        for (let level = 0; level < subdivisions; level++) {
            indices = this.subdivideSphere(positions, indices);
        }

        // Create vertex data with positions, normals, and texture coordinates (position + normal + texCoord = 8 floats per vertex)
        // For a sphere, the normal is the normalized position
        const vertexArray = new Float32Array(positions.length * 8);
        for (let i = 0; i < positions.length; i++) {
            const pos = positions[i];
            const scaledPos = [pos[0] * radius, pos[1] * radius, pos[2] * radius];
            // Position
            vertexArray[i * 8 + 0] = scaledPos[0];
            vertexArray[i * 8 + 1] = scaledPos[1];
            vertexArray[i * 8 + 2] = scaledPos[2];
            // Normal (normalized position for sphere)
            vertexArray[i * 8 + 3] = pos[0];
            vertexArray[i * 8 + 4] = pos[1];
            vertexArray[i * 8 + 5] = pos[2];
            // Texture coordinates (dummy for sphere - could calculate from spherical coordinates)
            vertexArray[i * 8 + 6] = 0.0;
            vertexArray[i * 8 + 7] = 0.0;
        }

        return {
            ...this.createBuffersFromData(vertexArray, indices),
            vertices: vertexArray,
            indices: indices,
        };
    }

    /**
     * Update camera
     * @param {Object} cameraParams - Camera parameters {eye, lookat, up, fov}
     * @param {number} aspect - Optional aspect ratio (if not provided, calculated from canvas)
     */
    updateCamera(cameraParams, aspect = null) {
        if (cameraParams.eye) this.camera.eye = cameraParams.eye;
        if (cameraParams.lookat) this.camera.lookat = cameraParams.lookat;
        if (cameraParams.up) this.camera.up = cameraParams.up;
        if (cameraParams.fov) this.camera.fov = cameraParams.fov;

        if (aspect === null) {
            const canvas = document.getElementById('webgpu-canvas');
            aspect = canvas.width / canvas.height;
        }
        this.updateProjectionMatrix(aspect);
        this.updateViewMatrix();
    }

    /**
     * Get camera
     */
    getCamera() {
        return { ...this.camera };
    }


    /**
     * Render the scene
     */
    render() {
        if (!this.device || !this.context || !this.renderPipeline) {
            return;
        }

        const canvas = document.getElementById('webgpu-canvas');
        if (!canvas) {
            return;
        }

        if (this.objects.length === 0) {
            return; // No objects to render yet
        }

        // Calculate light position from light direction
        // For directional light, light comes FROM the direction, so place light opposite to that direction
        const lightDirVec = LIGHTING_CONFIG.lightDirection;
        const lightDir = vec3(normalize(lightDirVec));

        // Place light far away in the direction opposite to where light is coming from
        // Scene center is roughly at [0, 0, 0], place light at distance 100
        const lightDistance = 200.0;
        const lightPos = vec3(
            -lightDir[0] * lightDistance,
            -lightDir[1] * lightDistance,
            -lightDir[2] * lightDistance
        );

        // Calculate light view and projection matrices
        const lightAt = vec3(0, 0, 0);
        const lightUp = vec3(0, 1, 0);
        const lightView = lookAt(lightPos, lightAt, lightUp);

        const shadowBoxSize = 20.0; // Covers an 80x80 area
        const lightProjection = ortho(
            -shadowBoxSize, shadowBoxSize,
            -shadowBoxSize, shadowBoxSize,
            0.1, 300.0
        );
        // Combined light view-projection matrix: P_l * V_l
        const lightViewProj = mult(lightProjection, lightView);

        const encoder = this.device.createCommandEncoder({ label: 'render encoder' });

        // Shadow map pass: render scene from light's point of view
        const shadowMapRenderPass = {
            label: 'shadow map pass',
            colorAttachments: [
                {
                    view: this.shadowMap.createView(),
                    clearValue: [1.0, 1.0, 1.0, 1.0],
                    loadOp: 'clear',
                    storeOp: 'store',
                }
            ],
            depthStencilAttachment: {
                view: this.shadowDepthTexture.createView(),
                depthClearValue: 1.0,
                depthLoadOp: 'clear',
                depthStoreOp: 'store',
            }
        };

        const shadowPass = encoder.beginRenderPass(shadowMapRenderPass);
        shadowPass.setPipeline(this.shadowDepthPipeline);

        // Set viewport to match shadow map size
        shadowPass.setViewport(0, 0, this.shadowMapSize, this.shadowMapSize, 0, 1);

        // Render each object from light's perspective
        for (const object of this.objects) {
            if (!object.vertexBuffer) {
                continue;
            }

            // Skip holes and objects that shouldn't cast shadows
            if (object.isHole || object.skipShadowPass) {
                continue;
            }

            // Update shadow depth uniform buffer
            const lightViewProjArray = flatten(lightViewProj);
            const modelArray = flatten(object.modelMatrix || mat4());
            const shadowDepthUniformData = new Float32Array(32); // 2 mat4s = 32 floats
            shadowDepthUniformData.set(lightViewProjArray, 0); // First 16 floats for lightViewProj
            shadowDepthUniformData.set(modelArray, 16); // Next 16 floats for model
            this.device.queue.writeBuffer(object.shadowDepthUniformBuffer, 0, shadowDepthUniformData);

            shadowPass.setBindGroup(0, object.shadowDepthBindGroup);
            shadowPass.setVertexBuffer(0, object.vertexBuffer);

            if (object.indexBuffer) {
                shadowPass.setIndexBuffer(object.indexBuffer, 'uint32');
                shadowPass.drawIndexed(object.vertexCount);
            } else {
                shadowPass.draw(object.vertexCount);
            }
        }

        shadowPass.end();

        // Main render pass: render scene with shadow mapping
        const renderPassDescriptor = createRenderPassDescriptor();

        // Set color attachment view
        renderPassDescriptor.colorAttachments[0].view =
            this.context.getCurrentTexture().createView();

        // Set depth attachment
        renderPassDescriptor.depthStencilAttachment.view = this.depthTextureView;

        const pass = encoder.beginRenderPass(renderPassDescriptor);

        pass.setPipeline(this.renderPipeline);

        // Render each object
        for (const object of this.objects) {
            if (!object.vertexBuffer) {
                continue;
            }
            this.updateMVPMatrix(object.modelMatrix);

            // Get material properties
            const material = object.material || {
                diffuse: object.materialColor || object.color || RENDERING_CONFIG.defaultMaterialColor,
                specular: LIGHTING_CONFIG.materials.default.specular,
                shininess: LIGHTING_CONFIG.materials.default.shininess,
            };

            // Get camera position for view direction
            const viewPos = this.camera.eye;

            // Prepare uniform data (now includes model and lightViewProj)
            // Buffer size: 3 mat4x4f (192 bytes) + 6 vec3f @size(16) (96 bytes) + 1 f32 padded (16 bytes) = 304 bytes = 76 floats
            const mvpArray = flatten(this.mvpMatrix);
            const modelArray = flatten(object.modelMatrix || mat4());
            const lightViewProjArray = flatten(lightViewProj);
            const uniformData = new Float32Array(76); // 304 bytes total

            let offset = 0;
            // MVP matrix (16 floats)
            uniformData.set(mvpArray, offset);
            offset += 16;
            // Model matrix (16 floats)
            uniformData.set(modelArray, offset);
            offset += 16;
            // Light view-projection matrix (16 floats)
            uniformData.set(lightViewProjArray, offset);
            offset += 16;
            // Material color (diffuse) (3 floats + 1 padding)
            uniformData[offset++] = material.diffuse[0];
            uniformData[offset++] = material.diffuse[1];
            uniformData[offset++] = material.diffuse[2];
            offset++;
            // Specular color (3 floats + 1 padding)
            uniformData[offset++] = material.specular[0];
            uniformData[offset++] = material.specular[1];
            uniformData[offset++] = material.specular[2];
            offset++;
            // Light direction (3 floats + 1 padding) - direction light comes FROM
            // Shader will negate it to get direction TO light
            uniformData[offset++] = lightDir[0];
            uniformData[offset++] = lightDir[1];
            uniformData[offset++] = lightDir[2];
            offset++;
            // // Light color (3 floats + 1 padding)
            uniformData[offset++] = LIGHTING_CONFIG.lightColor[0];
            uniformData[offset++] = LIGHTING_CONFIG.lightColor[1];
            uniformData[offset++] = LIGHTING_CONFIG.lightColor[2];
            offset++;
            // Ambient color (3 floats + 1 padding)
            uniformData[offset++] = LIGHTING_CONFIG.ambientColor[0];
            uniformData[offset++] = LIGHTING_CONFIG.ambientColor[1];
            uniformData[offset++] = LIGHTING_CONFIG.ambientColor[2];
            offset++;
            // View position (3 floats + 1 padding)
            uniformData[offset++] = viewPos[0];
            uniformData[offset++] = viewPos[1];
            uniformData[offset++] = viewPos[2];
            // Shininess (1 float)
            uniformData[offset++] = 10;

            // Update uniform buffer size to accommodate new data
            if (!object.uniformBuffer || object.uniformBuffer.size < uniformData.byteLength) {
                if (object.uniformBuffer) {
                    object.uniformBuffer.destroy();
                }
                object.uniformBuffer = this.device.createBuffer({
                    size: uniformData.byteLength,
                    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
                });
            }

            this.device.queue.writeBuffer(object.uniformBuffer, 0, uniformData);

            // Create or update bind group (with shadow map, texture, and sampler)
            // Recreate if bind group doesn't exist or if texture/sampler changed
            const texture = object.texture || this.defaultTexture;
            const sampler = object.sampler || this.defaultSampler;
            const needsUpdate = !object.bindGroup ||
                object._lastTexture !== texture ||
                object._lastSampler !== sampler;

            if (needsUpdate) {
                object.bindGroup = this.device.createBindGroup({
                    layout: this.bindGroupLayout,
                    entries: [
                        {
                            binding: 0,
                            resource: { buffer: object.uniformBuffer },
                        },
                        {
                            binding: 1,
                            resource: this.shadowMap.createView(),
                        },
                        {
                            binding: 2,
                            resource: texture.createView(),
                        },
                        {
                            binding: 3,
                            resource: sampler,
                        },
                    ]
                });
                object._lastTexture = texture;
                object._lastSampler = sampler;
            }

            pass.setBindGroup(0, object.bindGroup);
            pass.setVertexBuffer(0, object.vertexBuffer);

            if (object.indexBuffer) {
                pass.setIndexBuffer(object.indexBuffer, 'uint32');
                pass.drawIndexed(object.vertexCount);
            } else {
                pass.draw(object.vertexCount);
            }
        }

        pass.end();

        const commandBuffer = encoder.finish();
        this.device.queue.submit([commandBuffer]);
    }

    /**
     * Convert Ammo.js quaternion to MV.js mat4 rotation matrix
     */
    quaternionToMat4(q) {
        const x = q.x();
        const y = q.y();
        const z = q.z();
        const w = q.w();
        const [nx, ny, nz, nw] = normalize([x, y, z, w]);
        const s = 2 / Math.sqrt(sqr_norm([nx, ny, nz, nw]));
        const qv_qv = [nx * nx, ny * ny, nz * nz];
        const qv_qw = [nx * nw, ny * nw, nz * nw];

        return mat4(
            1 - s * (qv_qv[1] + qv_qv[2]), s * (nx * ny - qv_qw[2]), s * (nx * nz + qv_qw[1]), 0,
            s * (nx * ny + qv_qw[2]), 1 - s * (qv_qv[0] + qv_qv[2]), s * (ny * nz - qv_qw[0]), 0,
            s * (nx * nz - qv_qw[1]), s * (ny * nz + qv_qw[0]), 1 - s * (qv_qv[0] + qv_qv[1]), 0,
            0, 0, 0, 1
        );
    }

    syncPhysicsTransforms() {
        const world = physicsWorld.getWorld();
        if (!world) return;

        for (const object of this.objects) {
            if (object.skipPhysicsSync || !object.physicsBody) continue;

            const transform = object.physicsBody.getWorldTransform();
            const origin = transform.getOrigin();
            const rotation = transform.getRotation();

            const translation = translate(origin.x(), origin.y(), origin.z());

            const rotMatrix = this.quaternionToMat4(rotation);

            const s = object.originalScale || { x: 1, y: 1, z: 1 };
            const scaleMatrix = scalem(s.x, s.y, s.z);

            object.modelMatrix = mult(translation, mult(rotMatrix, scaleMatrix));
        }
    }

    /**
     * Create a circular disc/cylinder mesh
     * @param {number} radius - Radius of the disc
     * @param {number} height - Height of the disc
     * @param {number} segments - Number of segments around the circle (more = smoother)
     * @returns {Object} Object with vertex and index buffers
     */
    createCylinder(radius = 1.0, height = 1.0, segments = 32) {
        const halfHeight = height / 2;
        const positions = [];

        // Top and bottom center vertices
        positions.push(vec3(0, halfHeight, 0)); // Top center (index 0)
        positions.push(vec3(0, -halfHeight, 0)); // Bottom center (index 1)

        // Generate vertices for top and bottom circles
        const topCircle = this.generateCircleVertices(radius, halfHeight, segments);
        const bottomCircle = this.generateCircleVertices(radius, -halfHeight, segments);

        // Interleave top and bottom vertices
        for (let i = 0; i < topCircle.length; i++) {
            positions.push(topCircle[i]);
            positions.push(bottomCircle[i]);
        }

        // Generate indices
        const indices = [];
        const TOP_CENTER = 0;
        const BOTTOM_CENTER = 1;
        const TOP_START = 2;
        const BOTTOM_START = 3;

        // Top and bottom faces
        indices.push(...this.generateFanIndices(TOP_CENTER, TOP_START, segments, false));
        indices.push(...this.generateFanIndices(BOTTOM_CENTER, BOTTOM_START, segments, true));

        // Side faces
        indices.push(...this.generateSideIndices(TOP_START, BOTTOM_START, segments));

        // Create vertex array with normals
        const normalFn = (i, pos) => {
            if (i === 0) return vec3(0, 1, 0); // Top center
            if (i === 1) return vec3(0, -1, 0); // Bottom center
            return normalize([pos[0], 0, pos[2]]); // Side vertices
        };

        const vertexArray = this.createVertexArrayWithNormals(positions, normalFn);
        return this.createBuffersFromData(vertexArray, new Uint32Array(indices));
    }

    /**
     * Create a hole visual marker (circular dark area on the floor)
     * @param {number} x - X position
     * @param {number} y - Y position (on floor surface)
     * @param {number} z - Z position
     * @param {number} size - Diameter of the hole
     * @returns {Object} Hole object
     */
    createHole(x, y, z, size) {
        const radius = size / 2;
        const hole = this.createCylinder(radius, 0.1, 32);
        hole.modelMatrix = translate(x, y, z);
        hole.color = [0.1, 0.1, 0.15];
        hole.skipPhysicsSync = true;
        hole.isHole = true;
        return hole;
    }

    /**
     * Clear all objects from the scene
     */
    clearScene() {
        this.objects = [];
    }

    /**
     * Handle window resize
     * @param {HTMLCanvasElement} canvas - Canvas element
     */
    handleResize(canvas) {
        if (!canvas || !this.context) return;

        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        this.resizeDepthBuffer(canvas.width, canvas.height);
        this.updateCamera({}, canvas.width / canvas.height);
    }
}

// Export singleton instance
export const scene = new Scene();

