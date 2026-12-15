declare class WeilaRingBuffer {
    private readIndex;
    private writeIndex;
    private framesAvailable;
    private frameBuffer;
    private frameCount;
    constructor(frameCount: number, useFloat32: boolean);
    get frameAvailable(): number;
    push(frameBuffer: Int16Array | Float32Array): number;
    pull(frameBuffer: Int16Array | Float32Array): number;
    clear(): void;
    destroy(): void;
}
export { WeilaRingBuffer };
