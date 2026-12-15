import { WLBuildMsgRet } from './pb-wrapper-data';
declare const WeilaPBLoginWrapper: {
    buildLoginAppReq(account: string, password: string, countryCode: string, appId: string, appKey: string, md5?: boolean): WLBuildMsgRet;
    buildLogoutReq(): WLBuildMsgRet;
    buildHeartbeatReq(): WLBuildMsgRet;
    buildBindExtensionReq(verifyCode: string): WLBuildMsgRet;
    buildUnbindExtensionReq(subUserId: number): WLBuildMsgRet;
    buildGetExtensionInfoReq(subUserId: number): WLBuildMsgRet;
    buildGetExtensionListReq(): WLBuildMsgRet;
    buildSetExtensionConfig(subUserId: number, configKey: string, configValue: string): WLBuildMsgRet;
    buildShutdownExtensionReq(subUserId: number): WLBuildMsgRet;
    buildLockExtensionReq(subUserId: number): WLBuildMsgRet;
    buildUnlockExtensionReq(subUserId: number): WLBuildMsgRet;
    buildGetTokenReq(token: string): WLBuildMsgRet;
    buildRefreshTokenReq(): WLBuildMsgRet;
};
export { WeilaPBLoginWrapper };
