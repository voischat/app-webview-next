import { WL_IDbExtensionInfo, WL_IDbFriend, WL_IDbFriendInfo, WL_IDbGroup, WL_IDbMemberInfo, WL_IDbMsgData, WL_IDbNotification, WL_IDbService, WL_IDbServiceSessionInfo, WL_IDbServiceStaffInfo, WL_IDbUserInfo } from '../database/db-data';
import type { WL_IDbSession } from '../database/db-data';
import type { WL } from '../proto/weilapb';
interface WL_ExtEventCallback {
    (eventId: WL_ExtEventID, eventData: WL_ExtEventPayload): void;
}
interface WL_PbMsgErrorInfo {
    resultCode: number;
    errorMsg: string;
}
interface WL_DataPrepareInd {
    state: WL_DataPrepareState;
    msg: string;
}
declare enum WL_DataPrepareState {
    START_PREPARING = 0,
    PREPARE_PROGRESS_IND = 1,
    PREPARE_SUCC_END = 2,
    PREPARE_FAIL_END = 3
}
declare enum WL_PttAudioPlayState {
    PTT_AUDIO_PLAYING_START = 0,
    PTT_AUDIO_PLAYING = 1,
    PTT_AUDIO_PLAYING_END = 2
}
declare enum WL_PttAudioPlaySource {
    PTT_AUDIO_SRC_STREAM = 0,
    PTT_AUDIO_SRC_HISTORY = 1,
    PTT_AUDIO_SRC_SINGLE = 2
}
interface WL_PttPlayIndData {
    source: WL_PttAudioPlaySource;
    state: WL_PttAudioPlayState;
}
interface WL_PttPlayInd {
    msgData: WL_IDbMsgData | null;
    indData: WL_PttPlayIndData;
}
declare enum WL_PttRecordState {
    PTT_AUDIO_RECORDING_START = 0,
    PTT_AUDIO_RECORDING = 1,
    PTT_AUDIO_RECORDING_END = 2
}
interface WL_PttRecordInd {
    msgData: WL_IDbMsgData;
    state: WL_PttRecordState;
}
declare enum WL_ExtEventID {
    WL_EXT_DATA_PREPARE_IND = 0,
    WL_EXT_SYSTEM_EXCEPTION_IND = 1,
    WL_EXT_PTT_PLAY_IND = 2,
    WL_EXT_PTT_RECORD_IND = 3,
    WL_EXT_MSG_SEND_IND = 4,
    WL_EXT_NEW_MSG_RECV_IND = 5,
    WL_EXT_NEW_SESSION_OPEN_IND = 6,
    WL_EXT_SESSION_UPDATED_IND = 7,
    WL_EXT_NEW_NOTIFICATION_IND = 8,
    WL_EXT_GROUP_MODIFIED_IND = 9,
    WL_EXT_GROUP_MEMBERS_MODIFIED_IND = 10,
    WL_EXT_GROUP_DELETED_IND = 11,
    WL_EXT_GROUP_MEMBER_DELETED_IND = 12,
    WL_EXT_GROUP_NEW_MEMBER_JOINED_IND = 13,
    WL_EXT_FRIEND_DELETED_IND = 14,
    WL_EXT_FRIEND_MODIFIED_IND = 15,
    WL_EXT_FRIEND_NEW_IND = 16,
    WL_EXT_COMMON_SESSION_CHANGE_IND = 17,
    WL_EXT_COMMON_STAFF_INVITE_IND = 18,
    WL_EXT_COMMON_ANSWER_INVITE_IND = 19,
    WL_EXT_STAFF_ACCEPT_SESSION_IND = 20,
    WL_EXT_STAFF_EXIT_SESSION_IND = 21,
    WL_EXT_STAFF_CLOSE_SESSION_IND = 22,
    WL_EXT_STAFF_SESSION_INVITE_IND = 23,
    WL_EXT_STAFF_ANSWER_INVITE_IND = 24,
    WL_EXT_STAFF_REMOVED_SESSION_IND = 25,
    WL_EXT_DEVICE_BINDING_ANSWER_IND = 26,
    WL_EXT_KICKOUT_IND = 27,
    WL_EXT_MSG_AUDIO_READY_IND = 28
}
interface WL_KickoutInfo {
    reason: number;
    reasonText: string;
}
type WL_SubscribeTopic = 'sessionList' | 'messages';
interface WL_SessionListCallback {
    (sessions: WL_IDbSession[]): void;
}
interface WL_MessagesFilter {
    sessionId: string;
    sessionType: number;
}
interface WL_MessagesCallback {
    (msgData: WL_IDbMsgData): void;
}
interface WL_SubscribeOptions<F = undefined> {
    filter?: F;
    immediately?: boolean;
}
interface WL_SubscribeMap {
    sessionList: {
        callback: WL_SessionListCallback;
        options?: WL_SubscribeOptions;
    };
    messages: {
        callback: WL_MessagesCallback;
        options: WL_SubscribeOptions<WL_MessagesFilter>;
    };
}
declare enum WL_AnswerStatus {
    ANSWER_NORMAL = 0,
    ANSWER_ACCEPT = 1,
    ANSWER_REJECT = 2,
    ANSWER_IGNORE = 3
}
interface WL_FriendInviteInfo {
    inviterUserInfo: WL_IDbUserInfo | undefined;
    inviteDetail: string;
    createdTime: number;
    status: WL_AnswerStatus;
}
interface WL_FriendAnswerInviteInfo {
    inviteeUserInfo: WL_IDbUserInfo | undefined;
    status: WL_AnswerStatus;
}
interface WL_GroupInviteInfo {
    groupInfo: WL_IDbGroup | undefined;
    invitorUserInfo: WL_IDbUserInfo | undefined;
    status: WL_AnswerStatus;
}
interface WL_GroupAnswerInviteInfo {
    groupInfo: WL_IDbGroup | undefined;
    invitorUserInfo: WL_IDbUserInfo | undefined;
    inviteeUserInfo: WL_IDbUserInfo | undefined;
    status: WL_AnswerStatus;
    updated: number;
}
interface WL_GroupJoinInfo {
    groupInfo: WL_IDbGroup | undefined;
    joinUserInfo: WL_IDbUserInfo | undefined;
    status: WL_AnswerStatus;
    detail: string;
}
interface WL_GroupAnswerJoinInfo {
    groupInfo: WL_IDbGroup | undefined;
    joinUserInfo: WL_IDbUserInfo | undefined;
    answerUserInfo: WL_IDbUserInfo | undefined;
    status: WL_AnswerStatus;
    updated: number;
}
interface WL_GroupMemberDeleteInfo {
    groupId: string;
    initiatorId: number;
    userIdList: number[];
}
interface WL_StaffInvite {
    service: WL_IDbService;
    invitorInfo: WL_IDbServiceStaffInfo;
    content?: string;
}
interface WL_CommonAnswerStaffInvite {
    serviceId: number;
    userId: number;
    status: WL_AnswerStatus;
}
interface WL_StaffSessionInfo {
    sessionId: string;
    staffId: number;
}
interface WL_ServiceSessionInvite {
    session: WL_IDbServiceSessionInfo;
    content?: string;
}
interface WL_StaffAnswerSessionInvite {
    sessionId: string;
    invitee: WL_IDbServiceStaffInfo;
    status: WL_AnswerStatus;
}
interface WL_bindAnswerInfo {
    status: WL_AnswerStatus;
    deviceInfo: WL_IDbExtensionInfo;
    verifyCode: string;
    userInfo: WL_IDbUserInfo;
}
type WL_ExtEventPayload = WL_DataPrepareInd | WL_PttPlayInd | WL_PttRecordInd | WL_IDbMsgData | WL_IDbSession | WL_IDbNotification | WL_IDbGroup | WL_IDbMemberInfo | WL_IDbFriend | WL_IDbFriendInfo | WL_IDbServiceSessionInfo | WL_StaffInvite | WL_CommonAnswerStaffInvite | WL_StaffSessionInfo | WL_ServiceSessionInvite | WL_StaffAnswerSessionInvite | WL_bindAnswerInfo | WL_KickoutInfo | WL_GroupMemberDeleteInfo | WL.Group.IGroupMemberInfo[] | Error | null | string | number | boolean | undefined;
export { type WL_PbMsgErrorInfo, WL_ExtEventID, type WL_ExtEventPayload, WL_DataPrepareState, type WL_ExtEventCallback, WL_PttAudioPlayState, type WL_PttPlayInd, WL_PttRecordState, type WL_PttRecordInd, WL_AnswerStatus, type WL_DataPrepareInd, type WL_FriendInviteInfo, type WL_FriendAnswerInviteInfo, type WL_GroupInviteInfo, type WL_GroupAnswerInviteInfo, type WL_GroupJoinInfo, type WL_GroupAnswerJoinInfo, type WL_PttPlayIndData, WL_PttAudioPlaySource, type WL_CommonAnswerStaffInvite, type WL_StaffInvite, type WL_StaffSessionInfo, type WL_ServiceSessionInvite, type WL_StaffAnswerSessionInvite, type WL_bindAnswerInfo, type WL_GroupMemberDeleteInfo, type WL_KickoutInfo, type WL_SubscribeTopic, type WL_SessionListCallback, type WL_MessagesFilter, type WL_MessagesCallback, type WL_SubscribeOptions, type WL_SubscribeMap, };
