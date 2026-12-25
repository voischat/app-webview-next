import { WLBuildMsgRet, WLChangeFriendInfo } from './pb-wrapper-data';
import Long from 'long';
declare const WeilaPbFriendWrapper: {
    buildGetFriendInfoReq(latestUpdated: Long): WLBuildMsgRet;
    buildGetFriendUserInfoReq(userIdList: number[]): WLBuildMsgRet;
    buildGetFriendInvitationInfoReq(latestUpdated: Long): WLBuildMsgRet;
    buildFriendInviteReq(inviteeId: number, detail: string, remark?: string, subUserId?: number): WLBuildMsgRet;
    buildAnswerFriendInviteReq(inviterId: number, status: number, remark: string): WLBuildMsgRet;
    buildDeleteFriendReq(userId: number, subUserId?: number): WLBuildMsgRet;
    buildChangeFriendInfoReq(userId: number, changeFriendInfo: WLChangeFriendInfo): WLBuildMsgRet;
    buildGetFriendBlacklistReq(pageIndex: number, pageCount: number): WLBuildMsgRet;
    buildChangeFriendBlacklistReq(userIdList: number[], actionType: number): WLBuildMsgRet;
    buildGetOnlineFriendsReq(): WLBuildMsgRet;
    buildGetSubFriendInfoReq(subUserId: number): WLBuildMsgRet;
};
export { WeilaPbFriendWrapper };
