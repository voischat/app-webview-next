import { WL_CoreInterface } from './internal-data';
import { WL } from '../proto/weilapb';
import { WL_IDbExtension, WL_IDbUserInfo } from '../database/db-data';
declare function getKickoutReasonText(reason: number): string;
declare function getExtensionList(): Promise<WL_IDbExtension[]>;
export declare function createLoginModule(coreInterface: WL_CoreInterface): {
    onPbMsgHandler: (data: WL.Service.IServiceMessage) => void;
    getKickoutReasonText: typeof getKickoutReasonText;
    loginReq: (account: string, password: string, countryCode: string, md5?: boolean) => Promise<WL_IDbUserInfo>;
    logoutReq: () => Promise<boolean>;
    sendHeartbeat: () => Promise<boolean>;
    refreshToken: () => Promise<boolean>;
    bindDevice: (verifyCode: string) => Promise<number>;
    unbindDevice: (deviceUserId: number) => Promise<number>;
    initExtension: () => Promise<boolean>;
    getExtensionList: typeof getExtensionList;
    setDeviceConfig: (cfgKey: string, cfgValue: string, subUserId: number) => Promise<string>;
};
export {};
