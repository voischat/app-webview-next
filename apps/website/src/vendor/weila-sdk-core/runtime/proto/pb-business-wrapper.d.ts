import Long from 'long';
import { WLBuildMsgRet } from './pb-wrapper-data';
declare const WeilaPbBusinessWrapper: {
    buildCommonGetSessionsReq(sessionIds: Long[]): WLBuildMsgRet;
    buildCommonStaffInviteReq(serviceId: number, userIds: number[], content?: string): WLBuildMsgRet;
    buildCommonAnswerStaffInviteReq(serviceId: number, invitorId: number, status: number): WLBuildMsgRet;
    buildCommonGetStaffInviteReq(latestUpdated: number): WLBuildMsgRet;
    buildCommonStaffExitReq(serviceId: number): WLBuildMsgRet;
    buildCommonStaffDeleteReq(serviceId: number, userId: number): WLBuildMsgRet;
    buildStaffAcceptSessionReq(sessionId: Long): WLBuildMsgRet;
    buildStaffExitSessionReq(sessionId: Long): WLBuildMsgRet;
    buildStaffCloseSessionReq(sessionId: Long): WLBuildMsgRet;
    buildStaffSessionInviteReq(sessionId: Long, staffIds: number[], content?: string): WLBuildMsgRet;
    buildStaffAnswerSessionInviteReq(sessionId: Long, status: number): WLBuildMsgRet;
    buildStaffRemoveSessionStaffReq(sessionId: Long, staffIds: number[]): WLBuildMsgRet;
    buildStaffSearchStaffsReq(serviceId: number, pageIndex: number, pageSize: number, staffClass?: number): WLBuildMsgRet;
    buildStaffResetSessionReq(sessionId: Long): WLBuildMsgRet;
};
export { WeilaPbBusinessWrapper };
