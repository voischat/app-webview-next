import type { WLBuildMsgRet } from '../proto/pb-wrapper-data';
import { WL_PbMsgResponse } from './internal-data';
export default class WeilaPbDispatcher {
    private readonly sendNetworkData;
    private readonly waitingRspMap;
    private readonly sendingPbMsgList;
    constructor(sendNetworkData: (reqData: WLBuildMsgRet['reqData']) => void);
    sendPbMsg<T extends WL_PbMsgResponse = WL_PbMsgResponse>(buildPbMsg: WLBuildMsgRet, timeout?: number): Promise<T>;
    rspPbMsg(seq: number, resultCode: number, data: WL_PbMsgResponse): void;
    rejectAll(reason: string): void;
    checkTimeouts(): void;
    private processSendingPbMsg;
}
