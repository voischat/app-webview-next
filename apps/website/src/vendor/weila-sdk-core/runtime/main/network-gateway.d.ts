import type { MainFsmUserEvent } from '../fsm/machines';
import type WeilaPbDispatcher from './pb-dispatcher';
import { WL_NetworkEvent, WL_PbMsgHandler } from './internal-data';
interface WeilaNetworkGatewayDeps {
    sendToFsm(event: MainFsmUserEvent): void;
    dispatcher: WeilaPbDispatcher;
    pbMsgHandlers: Map<number, WL_PbMsgHandler>;
}
export default class WeilaNetworkGateway {
    private readonly deps;
    constructor(deps: WeilaNetworkGatewayDeps);
    onNetworkMessage(event: {
        data: WL_NetworkEvent;
    }): void;
}
export {};
