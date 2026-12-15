import { WL_NetworkEvent } from './internal-data';
interface WL_WorkerScope {
    addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
    postMessage(message: WL_NetworkEvent, options?: StructuredSerializeOptions): void;
}
declare class Network {
    private readonly ctx?;
    private readonly mainSide;
    private readonly maxRecvBufSize;
    private socket?;
    private recvBuffer;
    private currentRecv;
    private isConnected;
    private sendingPbMsgList;
    private webSockAddr?;
    constructor(ctx?: WL_WorkerScope);
    start(): void;
    addEventListener(type: 'message', listener: (event: MessageEvent<WL_NetworkEvent>) => void): void;
    postMessage(message: WL_NetworkEvent, _options?: StructuredSerializeOptions): void;
    private postToMain;
    private onSocketOpen;
    private onSocketRecv;
    private onSocketClose;
    private disconnect;
    private onSocketError;
    private connect;
    private processSending;
    private onMessage;
}
/**
 * SAFETY: worker-rspack-loader replaces this module under rspack (inert there); vitest and Node run the class inline.
 */
export default Network;
