import { WL_CoreInterface } from './internal-data';
import { WL } from '../proto/weilapb';
import { WL_IDbFriend } from '../database/db-data';
export declare function createFriendModule(coreInterface: WL_CoreInterface): {
    onPbMsgHandler: (data: WL.Service.IServiceMessage) => void;
    initFriends: () => Promise<boolean>;
    getFriendUserInfos: (userIds: number[]) => Promise<boolean>;
    answerFriendInvite: (inviterUserId: number, answerStatus: number, info: string) => Promise<boolean>;
    deleteFriends: (userIds: number[], subUserId?: number) => Promise<boolean>;
    getOnlineFriends: () => Promise<WL_IDbFriend[]>;
    inviteFriend: (inviteeId: number, detail: string, remark: string) => Promise<boolean>;
    inviteFriendsForDevice: (inviteeIds: number[], subUserId: number, detail: string) => Promise<boolean>;
    getDeviceSubFriends: (subUserId: number) => Promise<WL_IDbFriend[]>;
};
