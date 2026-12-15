import { WLMsgHeader } from './pb-wrapper-data';
export default class WeilaMsgHeader {
    value: WLMsgHeader;
    static readonly msgHeaderLen = 16;
    static readonly maxSeqNum = 32767;
    static globalSeqNum: number;
    constructor();
    getValue(): WLMsgHeader;
    static parseFromBuffer(buffer: Uint8Array): WeilaMsgHeader | undefined;
    static buildWeilaMsgHeader(serviceId: number, commandId: number, dataLength: number): WeilaMsgHeader;
    serializeToBuffer(): Uint8Array;
}
