import { WL } from './weilapb';
import { WLBuildMsgRet } from './pb-wrapper-data';
declare const BuildWeilaMsg: {
    buildWeilaMsgReq(serviceId: WL.Service.ServiceID, commandId: number, commandType: number, msgInstance: any, subUserId?: number): WLBuildMsgRet;
};
export { BuildWeilaMsg };
