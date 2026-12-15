import { mainFsm } from '../fsm/machines';
import type { MainFsmUserEvent } from '../fsm/machines';
import { WL_NetworkEventID } from './internal-data';
import type { WL_NetworkEventPayload } from './internal-data';
import { WL_ExtEventID, WL_ExtEventPayload } from './external-data';
import type { WL_IDbSession, WL_IDbUserInfo } from '../database/db-data';
interface WeilaMainFsmLoginModule {
    loginReq: (account: string, password: string, countryCode: string, md5: boolean) => Promise<WL_IDbUserInfo>;
    logoutReq: () => Promise<boolean>;
    sendHeartbeat: () => Promise<boolean>;
    refreshToken: () => Promise<boolean>;
    initExtension: () => Promise<boolean>;
}
export interface MainFsmDeps {
    loadResource: () => Promise<boolean>;
    sendNetworkEvent: (event: WL_NetworkEventID, data: WL_NetworkEventPayload) => void;
    sendExtEvent: (event: WL_ExtEventID, data: WL_ExtEventPayload) => void;
    sendToFsm: (event: MainFsmUserEvent) => void;
    setLoginUserInfo: (userInfo: WL_IDbUserInfo) => void;
    setLoginReady: (ready: boolean) => void;
    requestLogout: () => Promise<boolean>;
    checkWaitingTimeouts: () => void;
    rejectAll: (reason: string) => void;
    readonly maxRetryLoginTimes: number;
    readonly loginModule: WeilaMainFsmLoginModule;
    readonly friendModule: {
        initFriends: () => Promise<boolean>;
    };
    readonly groupModule: {
        initGroups: () => Promise<boolean>;
    };
    readonly businessModule: {
        initService: (dbSessionList: WL_IDbSession[]) => Promise<boolean>;
    };
    readonly sessionModule: {
        initSessions: () => Promise<boolean>;
        getSessionList: () => WL_IDbSession[];
    };
}
export declare function createMainFsmMachine(deps: MainFsmDeps): typeof mainFsm;
export {};
