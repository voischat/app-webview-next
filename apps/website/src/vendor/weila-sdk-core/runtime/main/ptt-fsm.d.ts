import type { PttFsmContext, PttFsmEvent } from '../fsm/machines';
import { WL_PttFsmListener } from './internal-data';
import { WL_AudioMsgData, WL_IDbMsgData, WL_PttMsgData } from '../database/db-data';
import type { StateValue } from 'xstate';
import { WLAudioEvent, WLPlayerType } from '../audio/audio-data';
import type { WL_AudioEventPayload } from '../audio/audio-data';
import { WL_ConfigID } from './config';
interface WL_PttMsgDataResult {
    msgData: WL_AudioMsgData;
    isNewAudioItem: boolean;
}
type PttState = {
    value: StateValue;
    historyValue: unknown;
    context: PttFsmContext;
    matches: (partialStateValue: string | Record<string, string>) => boolean;
    machine: {
        id: string;
    };
    getMeta: () => Record<string, {
        playType?: WLPlayerType;
    } | undefined>;
};
type PttActor = {
    getSnapshot(): PttState;
    subscribe(observer: (state: PttState) => void): {
        unsubscribe(): void;
    };
    send(event: PttFsmEvent): void;
    start(): void;
};
export type WLRingPlayer = {
    weila_playRing(id: WL_ConfigID): Promise<boolean>;
};
export interface WL_AudioPort {
    init(): Promise<boolean>;
    onAudioEvent(callback: (event: WLAudioEvent, data: WL_AudioEventPayload) => void): void;
    addAudioEventListener(callback: (event: WLAudioEvent, data: Uint8Array | number) => void): void;
    removeAudioEventListener(callback: (event: WLAudioEvent, data: Uint8Array | number) => void): void;
    putPlayerOpusData(playerType: WLPlayerType, opusData: Uint8Array[] | null): void;
    getPlayerPlayedMs(playerType: WLPlayerType): Promise<number>;
    openPlayer(playerType: WLPlayerType, sampleRate: number): Promise<boolean>;
    closePlayer(playerType: WLPlayerType): Promise<boolean>;
    isPlayerStarted(playerType: WLPlayerType): boolean;
    startPlay(playerType: WLPlayerType): Promise<boolean>;
    stopPlay(playerType: WLPlayerType): Promise<boolean>;
    pausePlay(playerType: WLPlayerType): Promise<boolean>;
    resumePlay(playerType: WLPlayerType): Promise<boolean>;
    openRecorder(sampleRate: number, bitRate: number): Promise<boolean>;
    closeRecorder(): Promise<boolean>;
    startRecord(): Promise<boolean>;
    stopRecord(): Promise<boolean>;
}
export declare function nextPttSeq(): number;
export declare function getPttSeq(): number;
export interface PttFsmController {
    readonly service: PttActor;
    initAudio(): Promise<boolean>;
    playSingle(msgData: WL_IDbMsgData): Promise<boolean>;
    playHistory(msgDatas: WL_IDbMsgData[]): Promise<boolean>;
    requestTalk(): Promise<boolean>;
    releaseTalkByError(): Promise<boolean>;
    releaseTalk(): Promise<boolean>;
    stopPlayAudio(): void;
    waitForIdle(timeoutMs?: number): Promise<void>;
    playNext(): void;
    pausePlayAudio(): void;
    resumePlayAudio(): void;
    getPlayProgressMs(): Promise<number>;
    putAudioMsgData(msgData: WL_IDbMsgData, shouldSave: boolean): void;
    putPttMsgData(msgData: WL_PttMsgData): Promise<WL_PttMsgDataResult>;
    isIdle(): boolean;
}
export declare function createPttFsm(listener: WL_PttFsmListener, audio: WL_AudioPort, ring: WLRingPlayer): PttFsmController;
export {};
