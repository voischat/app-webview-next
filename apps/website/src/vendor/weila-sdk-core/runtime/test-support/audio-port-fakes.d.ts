import type { Mock } from 'vitest';
import { WLAudioEvent } from '../audio/audio-data';
import type { WLPlayerType, WL_AudioEventPayload } from '../audio/audio-data';
import { WL_ConfigID } from '../main/config';
import type { WL_AudioPort, WLRingPlayer } from '../main/ptt-fsm';
export interface AudioPortFake extends WL_AudioPort {
    init: Mock<() => Promise<boolean>>;
    onAudioEvent: Mock<(callback: (event: WLAudioEvent, data: WL_AudioEventPayload) => void) => void>;
    addAudioEventListener: Mock<(callback: (event: WLAudioEvent, data: Uint8Array | number) => void) => void>;
    removeAudioEventListener: Mock<(callback: (event: WLAudioEvent, data: Uint8Array | number) => void) => void>;
    putPlayerOpusData: Mock<(playerType: WLPlayerType, opusData: Uint8Array[] | null) => void>;
    getPlayerPlayedMs: Mock<(playerType: WLPlayerType) => Promise<number>>;
    openPlayer: Mock<(playerType: WLPlayerType, sampleRate: number) => Promise<boolean>>;
    closePlayer: Mock<(playerType: WLPlayerType) => Promise<boolean>>;
    isPlayerStarted: Mock<(playerType: WLPlayerType) => boolean>;
    startPlay: Mock<(playerType: WLPlayerType) => Promise<boolean>>;
    stopPlay: Mock<(playerType: WLPlayerType) => Promise<boolean>>;
    pausePlay: Mock<(playerType: WLPlayerType) => Promise<boolean>>;
    resumePlay: Mock<(playerType: WLPlayerType) => Promise<boolean>>;
    openRecorder: Mock<(sampleRate: number, bitRate: number) => Promise<boolean>>;
    closeRecorder: Mock<() => Promise<boolean>>;
    startRecord: Mock<() => Promise<boolean>>;
    stopRecord: Mock<() => Promise<boolean>>;
    emitRecorderFrame(data: Uint8Array): void;
}
export interface RingPlayerFake extends WLRingPlayer {
    weila_playRing: Mock<(id: WL_ConfigID) => Promise<boolean>>;
}
export declare function createAudioPortFake(): AudioPortFake;
export declare function createRingPlayerFake(): RingPlayerFake;
