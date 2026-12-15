import { WLBuildMsgRet, WLChangeUserInfoData } from './pb-wrapper-data';
declare const WeilaPbUserWrapper: {
    buildGetUserInfoReq(key: string): WLBuildMsgRet;
    buildChangeUserInfoReq(changeUserInfo: WLChangeUserInfoData): WLBuildMsgRet;
    buildGetConfigReq(): WLBuildMsgRet;
    buildSetConfigReq(userId: number, key: string, value: string, subUserId: number): WLBuildMsgRet;
};
export { WeilaPbUserWrapper };
