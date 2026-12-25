import { WLBuildMsgRet, WLLocationControl, WLLocationInfo, WLSessionInfo } from './pb-wrapper-data';
declare const WeilaPbLocationWrapper: {
    buildReportLocationReq(locationInfo: WLLocationInfo, sessionInfoList: WLSessionInfo[], appId: string, extensionType: number, extensionBody?: string): WLBuildMsgRet;
    buildGetLocationReq(sessionInfo: WLSessionInfo, userIdList: number[]): WLBuildMsgRet;
    buildLocationControlReq(sessionInfo: WLSessionInfo, locationControl: WLLocationControl, userIdList: number[]): WLBuildMsgRet;
};
export { WeilaPbLocationWrapper };
