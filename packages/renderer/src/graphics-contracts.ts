/**
 * Backend-independent graphics contracts.
 *
 * All spatial values use logical CSS pixels.
 * Time values use seconds.
 * Device resolution is applied by the renderer.
 */

export type GraphicsBackend =
    | "canvas2d"
    | "webgl"
    | "webgpu";

export type GraphicsLifecycleState =
    | "created"
    | "initializing"
    | "ready"
    | "suspended"
    | "destroying"
    | "destroyed"
    | "failed";

export type GraphicsPowerPreference =
    | "default"
    | "low-power"
    | "high-performance";

export type TextureSampling =
    | "nearest"
    | "linear";

export interface GraphicsViewport {
    readonly width: number;
    readonly height: number;
    readonly resolution: number;
}

export interface GraphicsConfiguration {
    readonly preferredBackend: GraphicsBackend;
    readonly backgroundAlpha: number;
    readonly antialias: boolean;
    readonly textureSampling: TextureSampling;
    readonly autoDensity: boolean;
    readonly powerPreference: GraphicsPowerPreference;
    readonly maxResolution: number;
    readonly maxCharacters: number;
    readonly maxParticles: number;
}

export interface GraphicsCapabilities {
    readonly backend: GraphicsBackend;
    readonly hardwareAccelerated: boolean;
    readonly transparency: boolean;
    readonly maxTextureSize: number;
}

export interface RenderCharacter {
    readonly instanceId: string;
    readonly definitionId: string;
    readonly textureId: string;
    readonly frameIndex: number;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly facing: -1 | 1;
    readonly opacity: number;
    readonly visible: boolean;
    readonly layer: number;
}

export interface RenderParticle {
    readonly instanceId: string;
    readonly textureId: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly rotation: number;
    readonly opacity: number;
    readonly visible: boolean;
    readonly layer: number;
}

export interface RenderFrame {
    readonly sequence: number;
    readonly elapsedSeconds: number;
    readonly interpolation: number;
    readonly characters: readonly RenderCharacter[];
    readonly particles: readonly RenderParticle[];
}

export interface GraphicsRenderer {
    readonly state: GraphicsLifecycleState;
    readonly canvas: HTMLCanvasElement | null;
    readonly capabilities: GraphicsCapabilities | null;
    readonly viewport: GraphicsViewport | null;

    initialize(
        viewport: GraphicsViewport,
        configuration: GraphicsConfiguration
    ): Promise<void>;

    resize(viewport: GraphicsViewport): void;

    render(frame: RenderFrame): void;

    suspend(): void;

    resume(): void;

    destroy(): Promise<void>;
}

export const DEFAULT_GRAPHICS_CONFIGURATION:
    Readonly<GraphicsConfiguration> = Object.freeze({
        preferredBackend: "webgl",
        backgroundAlpha: 0,
        antialias: false,
        textureSampling: "nearest",
        autoDensity: true,
        powerPreference: "low-power",
        maxResolution: 2,
        maxCharacters: 32,
        maxParticles: 256
    });

export function createGraphicsConfiguration(
    overrides: Partial<GraphicsConfiguration> = {}
): GraphicsConfiguration {
    return {
        ...DEFAULT_GRAPHICS_CONFIGURATION,
        ...overrides
    };
}

export function createEmptyRenderFrame(
    sequence = 0,
    elapsedSeconds = 0
): RenderFrame {
    return {
        sequence,
        elapsedSeconds,
        interpolation: 0,
        characters: [],
        particles: []
    };
}
