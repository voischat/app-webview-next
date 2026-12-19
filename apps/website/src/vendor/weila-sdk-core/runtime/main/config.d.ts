declare enum WL_ConfigID {
    WL_RES_RING_START_PLAY_ID = 0,
    WL_RES_RING_STOP_PLAY_ID = 1,
    WL_RES_RING_START_RECORD_ID = 2,
    WL_RES_RING_STOP_RECORD_ID = 3,
    WL_RES_DATA_OPUS_WASM_ID = 4
}
interface IConfigData {
    resource_url?: string | null;
    resource_data?: Uint8Array;
    version: number;
    latestTime: number;
}
interface SetConfigDataParam {
    id: WL_ConfigID;
    url: string;
    version: number;
}
declare function setConfigData(params: SetConfigDataParam[]): void;
declare const WLConfig: {
    loadResource(): Promise<boolean>;
    fetchUrl(url: string): Promise<ArrayBuffer>;
    getConfigData(id: WL_ConfigID): Promise<IConfigData | undefined>;
};
export { WLConfig, WL_ConfigID, setConfigData };
export type { SetConfigDataParam };
