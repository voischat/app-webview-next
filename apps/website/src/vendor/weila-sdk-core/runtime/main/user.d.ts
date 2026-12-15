import { WL_CoreInterface } from './internal-data';
import { WL } from '../proto/weilapb';
import { WL_IDbUserInfo } from '../database/db-data';
export declare function createUserModule(coreInterface: WL_CoreInterface): {
    onPbMsgHandler: (data: WL.Service.IServiceMessage) => void;
    searchUserByNumber: (key: string) => Promise<WL_IDbUserInfo[]>;
};
