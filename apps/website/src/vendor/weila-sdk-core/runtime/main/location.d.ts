import { WL_CoreInterface } from './internal-data';
import { WL } from '../proto/weilapb';
import { WL_IDbLocationInfo } from '../database/db-data';
export declare function createLocationModule(coreInterface: WL_CoreInterface): {
    onPbMsgHandler: (data: WL.Service.IServiceMessage) => void;
    getLocation: (sessionId: string, sessionType: number) => Promise<WL_IDbLocationInfo[]>;
};
