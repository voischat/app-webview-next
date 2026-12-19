export interface WL_AudioInitializable {
    weila_audioInit(): Promise<boolean>;
}
export interface WL_AudioInitControllerOptions {
    getCore: () => WL_AudioInitializable | null | undefined;
    setInitialized?: (initialized: boolean) => void;
    onDeferredInitError?: (error: Error) => void;
    onInitialInitError?: (error: Error) => void;
    targetWindow?: Window;
    gestureEvents?: Array<keyof WindowEventMap>;
}
export interface WL_AudioInitController {
    ensureInitialized(): Promise<boolean>;
    initializeWithUserGestureRetry(): void;
    reset(): void;
    isInitialized(): boolean;
}
export declare function createWeilaAudioInitController(options: WL_AudioInitControllerOptions): WL_AudioInitController;
