import { WL } from '../proto/weilapb';
import { WL_PttPayload } from './internal-data';
import { WL_IDbAudioData, WL_IDbMsgData } from '../database/db-data';
import { WL_PttPackType } from './internal-data';
import type { WL_PttPacket } from './internal-data';
declare function fetchWithTimeout(input: RequestInfo, init?: RequestInit, timeout?: number): Promise<Response>;
declare function getPbResultCodeMessage(resultCode: WL.Service.ResultCode): string;
declare function getErrorMsg(errorMsg: string): string;
declare function toError(cause: unknown): Error;
interface DecoratorTarget {
    readonly constructor: unknown;
}
declare function AsyncTime(notShow?: boolean): (_target: DecoratorTarget, propertyKey: string, descriptor: PropertyDescriptor) => void;
declare function SyncTime(notShow?: boolean): (_target: DecoratorTarget, propertyKey: string, descriptor: PropertyDescriptor) => void;
interface AppAuthInfo {
    appId: string | undefined;
    appKey: string | undefined;
}
declare function getAppKeyAndId(): AppAuthInfo;
interface WL_PttPackState {
    curMarker: WL_PttPackType;
    seqOfPackage: number;
    seq: number;
}
interface WL_PttPackResult {
    packet: WL_PttPacket;
    nextState: WL_PttPackState;
}
declare function packPttPacket(frames: Uint8Array[], state: WL_PttPackState, lastPacket: boolean): WL_PttPackResult;
declare function getWebsocketAddr(): string;
declare function fetchAudioDataFromUrl(url: string): Promise<WL_IDbAudioData | undefined>;
declare function decompositionAudioData(pttData: Uint8Array): WL_PttPayload[];
declare function getOpusDataFrameCount(pttData: Uint8Array): number;
declare function getOpusDataListFromPttData(pttData: Uint8Array): Uint8Array[];
declare function calculateOpusDataFrame(opusData: Uint8Array): number;
declare function calculateAudioDuration(frameCount: number): number;
declare function getMsgDataIdByCombo(msgData: WL_IDbMsgData, seq: number): string;
export { fetchWithTimeout, packPttPacket, fetchAudioDataFromUrl, getPbResultCodeMessage, getErrorMsg, toError, AsyncTime, SyncTime, getAppKeyAndId, getOpusDataFrameCount, decompositionAudioData, getOpusDataListFromPttData, calculateOpusDataFrame, calculateAudioDuration, getWebsocketAddr, getMsgDataIdByCombo, };
