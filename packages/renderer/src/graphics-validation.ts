import type {
    GraphicsConfiguration,
    GraphicsViewport,
    RenderCharacter,
    RenderParticle,
    RenderFrame
} from "./graphics-contracts";

function finite(value: number, name: string): void {
    if (!Number.isFinite(value)) {
        throw new RangeError(`${name} must be finite`);
    }
}

function positive(value: number, name: string): void {
    finite(value, name);

    if (value <= 0) {
        throw new RangeError(`${name} must be positive`);
    }
}

function integer(
    value: number,
    minimum: number,
    name: string
): void {
    if (
        !Number.isSafeInteger(value) ||
        value < minimum
    ) {
        throw new RangeError(`${name} is invalid`);
    }
}

function range(
    value: number,
    minimum: number,
    maximum: number,
    name: string
): void {
    finite(value, name);

    if (value < minimum || value > maximum) {
        throw new RangeError(`${name} is out of range`);
    }
}

function identifier(value: string, name: string): void {
    if (
        typeof value !== "string" ||
        value.trim().length === 0
    ) {
        throw new TypeError(`${name} is invalid`);
    }
}

function boolean(value: boolean, name: string): void {
    if (typeof value !== "boolean") {
        throw new TypeError(`${name} must be boolean`);
    }
}

export function validateGraphicsConfiguration(
    configuration: GraphicsConfiguration
): void {
    if (
        !["canvas2d", "webgl", "webgpu"].includes(
            configuration.preferredBackend
        )
    ) {
        throw new TypeError("Invalid graphics backend");
    }

    if (
        !["nearest", "linear"].includes(
            configuration.textureSampling
        )
    ) {
        throw new TypeError("Invalid texture sampling");
    }

    if (
        !["default", "low-power", "high-performance"].includes(
            configuration.powerPreference
        )
    ) {
        throw new TypeError("Invalid power preference");
    }

    range(
        configuration.backgroundAlpha,
        0,
        1,
        "backgroundAlpha"
    );

    boolean(configuration.antialias, "antialias");
    boolean(configuration.autoDensity, "autoDensity");

    range(
        configuration.maxResolution,
        1,
        4,
        "maxResolution"
    );

    integer(
        configuration.maxCharacters,
        0,
        "maxCharacters"
    );

    integer(
        configuration.maxParticles,
        0,
        "maxParticles"
    );
}

export function validateGraphicsViewport(
    viewport: GraphicsViewport
): void {
    integer(viewport.width, 1, "viewport.width");
    integer(viewport.height, 1, "viewport.height");
    positive(viewport.resolution, "viewport.resolution");
}

export function normalizeGraphicsViewport(
    viewport: GraphicsViewport,
    configuration: GraphicsConfiguration
): GraphicsViewport {
    validateGraphicsConfiguration(configuration);
    validateGraphicsViewport(viewport);

    return {
        width: viewport.width,
        height: viewport.height,
        resolution: Math.min(
            viewport.resolution,
            configuration.maxResolution
        )
    };
}

function validateVisualElement(
    element: RenderCharacter | RenderParticle
): void {
    identifier(element.instanceId, "instanceId");
    identifier(element.textureId, "textureId");

    finite(element.x, "x");
    finite(element.y, "y");

    positive(element.width, "width");
    positive(element.height, "height");

    range(element.opacity, 0, 1, "opacity");

    boolean(element.visible, "visible");
    finite(element.layer, "layer");
}

export function validateRenderCharacter(
    character: RenderCharacter
): void {
    validateVisualElement(character);

    identifier(character.definitionId, "definitionId");

    integer(character.frameIndex, 0, "frameIndex");

    if (
        character.facing !== -1 &&
        character.facing !== 1
    ) {
        throw new RangeError("Invalid character facing");
    }
}

export function validateRenderParticle(
    particle: RenderParticle
): void {
    validateVisualElement(particle);
    finite(particle.rotation, "rotation");
}

export function validateRenderFrame(
    frame: RenderFrame,
    configuration: GraphicsConfiguration
): void {
    validateGraphicsConfiguration(configuration);

    integer(frame.sequence, 0, "sequence");

    finite(frame.elapsedSeconds, "elapsedSeconds");

    if (frame.elapsedSeconds < 0) {
        throw new RangeError("Invalid elapsedSeconds");
    }

    range(frame.interpolation, 0, 1, "interpolation");

    if (
        !Array.isArray(frame.characters) ||
        !Array.isArray(frame.particles)
    ) {
        throw new TypeError("Invalid frame collections");
    }

    if (
        frame.characters.length >
        configuration.maxCharacters
    ) {
        throw new RangeError("Character budget exceeded");
    }

    if (
        frame.particles.length >
        configuration.maxParticles
    ) {
        throw new RangeError("Particle budget exceeded");
    }

    const instances = new Set<string>();

    function register(id: string): void {
        if (instances.has(id)) {
            throw new Error(`Duplicate instance: ${id}`);
        }

        instances.add(id);
    }

    for (const character of frame.characters) {
        validateRenderCharacter(character);
        register(character.instanceId);
    }

    for (const particle of frame.particles) {
        validateRenderParticle(particle);
        register(particle.instanceId);
    }
}
