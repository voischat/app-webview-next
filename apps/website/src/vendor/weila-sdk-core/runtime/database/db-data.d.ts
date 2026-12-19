import { WL } from '../proto/weilapb';
import type { WL_FriendAnswerInviteInfo, WL_FriendInviteInfo, WL_GroupAnswerJoinInfo, WL_GroupInviteInfo, WL_GroupJoinInfo } from '../main/external-data';
import { type JsonValue } from '../main/type-guards';
declare enum WL_IDbSettingID {
    SETTING_LOGIN_TOKEN = 0,
    SETTING_SESSION_LATEST_UPDATE = 1,
    SETTING_FRIEND_LATEST_UPDATE = 2,
    SETTING_GROUP_LATEST_UPDATE = 3,
    SETTING_SUB_USERINFO_VER_UPDATE = 4,
    SETTING_MSG_SENDING_SEQ = 5,
    SETTING_CORP_SESSION_LATEST_UPDATE = 6
}
type WL_IDbSettingData = string | number | null;
interface WL_IDbSetting {
    id: WL_IDbSettingID;
    data: WL_IDbSettingData;
}
declare enum WL_IDbSessionStatus {
    SESSION_ACTIVATE = 0,
    SESSION_DEACTIVATE = 1,
    SESSION_INVALID = 2
}
declare const WL_IDbSessionType: {
    readonly SESSION_INDIVIDUAL_TYPE: WL.Common.SessionType.SESSION_TYPE_SINGLE;
    readonly SESSION_GROUP_TYPE: WL.Common.SessionType.SESSION_TYPE_GROUP;
    readonly SESSION_ROOM_TYPE: WL.Common.SessionType.SESSION_TYPE_ROOM;
    readonly SESSION_SERVICE_TYPE: WL.Common.SessionType.SESSION_TYPE_SERVICE;
    readonly SESSION_CORP_INDIVIDUAL_TYPE: WL.Common.SessionType.SESSION_TYPE_CORP_SINGLE;
    readonly SESSION_CORP_GROUP_TYPE: WL.Common.SessionType.SESSION_TYPE_CORP_GROUP;
    readonly SESSION_CORP_GROUP_TMP_TYPE: WL.Common.SessionType.SESSION_TYPE_CORP_GROUP_TMP;
};
type WL_IDbSessionType = (typeof WL_IDbSessionType)[keyof typeof WL_IDbSessionType];
declare function isIndividualSessionType(sessionType: number): boolean;
declare function isGroupSessionType(sessionType: number): boolean;
declare function isServiceSessionType(sessionType: number): boolean;
declare function applySessionExtraProfile(session: WL_IDbSession): boolean;
declare function inheritSessionProfile(session: WL_IDbSession, existingSession?: WL_IDbSession): void;
type WL_IDbSessionExtra = {
    sessionName?: string;
    sessionAvatar?: string;
    memberCount?: number;
} & Record<string, JsonValue>;
interface WL_IDbSession {
    combo_id_type: string;
    sessionId: string;
    sessionType: WL_IDbSessionType;
    sessionName: string;
    sessionAvatar: string;
    readMsgId: number;
    lastMsgId: number;
    unreadCount?: number;
    latestUpdate: number;
    status: WL_IDbSessionStatus;
    extra?: WL_IDbSessionExtra;
    lastMsgData?: WL_IDbMsgData;
}
interface WL_IDbSessionSettingParams {
    tts?: boolean;
    mute?: boolean;
    loactionShared?: boolean;
}
interface WL_SessionProfileUpdate {
    sessionName?: string;
    sessionAvatar?: string;
    memberCount?: number;
    extra?: WL_IDbSessionExtra;
}
interface WL_Profile {
    name?: string;
    avatar?: string;
    weilaNum?: string;
    memberCount?: number;
    extra?: WL_IDbSessionExtra;
}
type WL_ProfileResolver = (userId: number) => Promise<WL_Profile | null | undefined>;
type WL_GroupProfileResolver = (groupId: string) => Promise<WL_Profile | null | undefined>;
type WL_SessionProfileResolver = (session: WL_IDbSession) => Promise<WL_SessionProfileUpdate | null | undefined>;
interface WL_IDbSessionSetting {
    combo_id_type: string;
    sessionId: string;
    sessionType: number;
    tts: boolean;
    mute: boolean;
    loactionShared: boolean;
}
interface WL_IDbUserInfo {
    userId: number;
    weilaNum: string;
    sex: number;
    nick: string;
    pinyinName: string;
    avatar: string;
    email?: string;
    phone?: string;
    countryCode?: string;
    status: number;
    signature?: string;
    userType: number;
    created: number;
}
declare enum WL_IDbGroupType {
    GROUP_NORMAL = 1,
    GROUP_TEMP = 2,
    GROUP_COMPANY_NORMAL = 33,
    GROUP_COMPANY_DEPT = 34
}
declare enum WL_IDbGroupPublicType {
    GROUP_PUBLIC_CLOSE = 1,
    GROUP_PUBLIC_OPEN = 2
}
declare enum WL_IDbGroupAuthType {
    GROUP_AUTH_NONE = 1,
    GROUP_AUTH_CONFIRM = 2,
    GROUP_AUTH_CONFIRM_OR_PASSWORD = 3,
    GROUP_AUTH_CONFIRM_AND_PASSWORD = 4
}
declare enum WL_IDbMemberType {
    NORMAL_MEMBER_TYPE = 1,
    ADMIN_MEMBER_TYPE = 2
}
interface WL_IDbGroup {
    groupId: string;
    name: string;
    pinyinName: string;
    avatar: string;
    groupNum: string;
    ownerId: number;
    groupType: WL_IDbGroupType;
    desc?: string;
    publicType: WL_IDbGroupPublicType;
    authType: WL_IDbGroupAuthType;
    groupClass: number;
    audioQuality: number;
    speechEnable: boolean;
    home?: string;
    latitude?: string;
    longitude?: string;
    burstType: number;
    memberLimit: number;
    memberCount: number;
    memberVersion: number;
    version: number;
    created: number;
}
declare enum WL_IDbMemberStatus {
    MEMBER_NORMAL_STATUS = 0,
    MEMBER_QUIT_STATUS = 1
}
interface WL_IDbMemberInfo {
    combo_gid_uid: string;
    groupId: string;
    userId: number;
    status: WL_IDbMemberStatus;
    memberType: WL_IDbMemberType;
    remark?: string;
    priority: number;
    speechEnable: boolean;
    speechDisableTimeout: number;
    blockedStatus: boolean;
    tts: boolean;
    locationShared: boolean;
    created: number;
}
interface WL_IDbGroupMember {
    memberInfo: WL_IDbMemberInfo;
    userInfo?: WL_IDbUserInfo;
}
declare enum WL_IDbFriendStatus {
    FRIEND_NORMAL_STATUS = 0,
    FRIEND_DELETED_STATUS = 1
}
interface WL_IDbFriendInfo {
    userId: number;
    status: WL_IDbFriendStatus;
    remark?: string;
    label?: string;
    desc?: string;
    blockedStatus: boolean;
    tts: boolean;
    locationShared: boolean;
    extension?: string;
}
interface WL_IDbFriend {
    friendInfo: WL_IDbFriendInfo;
    userInfo: WL_IDbUserInfo | null;
}
declare enum WL_IDbMsgDataType {
    WL_DB_MSG_DATA_TEXT_TYPE = 0,
    WL_DB_MSG_DATA_AUDIO_TYPE = 1,
    WL_DB_MSG_DATA_IMAGE_TYPE = 2,
    WL_DB_MSG_DATA_VIDEO_TYPE = 3,
    WL_DB_MSG_DATA_FILE_TYPE = 4,
    WL_DB_MSG_DATA_LOCATION_TYPE = 5,
    WL_DB_MSG_DATA_COMMAND_TYPE = 6,
    WL_DB_MSG_DATA_PTT_TYPE = 7,
    WL_DB_MSG_DATA_SERVICE_TYPE = 8,
    WL_DB_MSG_DATA_SWITCH_TYPE = 9,
    WL_DB_MSG_DATA_WITHDRAW_TYPE = 10,
    WL_DB_MSG_DATA_UNKNOWN_TYPE = 11
}
declare enum WL_IDbMsgDataStatus {
    WL_DB_MSG_DATA_STATUS_NEW = 0,
    WL_DB_MSG_DATA_STATUS_SENT = 1,
    WL_DB_MSG_DATA_STATUS_UNSENT = 2,
    WL_DB_MSG_DATA_STATUS_READ = 3,
    WL_DB_MSG_DATA_STATUS_SENDING = 4,
    WL_DB_MSG_DATA_STATUS_WITHDRAW = 5,
    WL_DB_MSG_DATA_STATUS_ERR = 6
}
interface WL_IDbAudioData {
    frameCount: number;
    data?: Uint8Array;
    audioUrl?: string;
}
interface WL_IDbFileData {
    fileSize: number;
    fileName?: string;
    fileUrl?: string;
    fileThumbnail?: string;
}
interface WL_IDbLocationShared {
    locationType: string;
    latitude: number;
    longitude: number;
    title?: string;
    name?: string;
    address?: string;
    mapUrl?: string;
}
type WL_IDbServicePayload = {
    type: 'qrcode';
    url?: string;
    name?: string;
    desc?: string;
    sessionId?: string;
    sessionType?: number;
} | {
    type: 'session-member-change';
    action: 'join' | 'exit';
    members: Array<{
        userId: number;
        nick: string;
    }>;
} | {
    type: 'group-destroy';
} | {
    type: 'alarm-power';
    userId?: number;
    userNumber?: string;
    userNick?: string;
    userAvatar?: string;
    timestamp?: number;
    info?: string;
} | {
    type: 'alarm-geofence';
    userId?: number;
    userNumber?: string;
    userNick?: string;
    userAvatar?: string;
    geofenceId?: number;
    latitude?: number;
    longitude?: number;
    locationType?: number;
    transitionType?: number;
    timestamp?: number;
    address?: string;
} | {
    type: 'alarm-sos';
    userId?: number;
    userNumber?: string;
    userNick?: string;
    userAvatar?: string;
    latitude?: number;
    longitude?: number;
    locationType?: number;
    timestamp?: number;
    address?: string;
    info?: string;
} | {
    type: 'unknown';
    raw: string;
};
interface WL_IDbPttData {
    seq: number;
    seqInPackage: number;
    sourceType: number;
    frameCount: number;
    mark: number;
    data: Uint8Array;
}
interface WL_MsgBase {
    combo_id: string;
    senderId: number;
    sessionId: string;
    sessionType: number;
    msgId: number;
    created: number;
    autoReply: number;
    status: WL_IDbMsgDataStatus;
    tag?: string;
}
type WL_MediaMsgType = WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE | WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE | WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE;
type WL_MsgContent = {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_TEXT_TYPE;
    textData: string;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_AUDIO_TYPE;
    audioData: WL_IDbAudioData;
    pttData?: WL_IDbPttData;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE;
    fileInfo: WL_IDbFileData;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE;
    fileInfo: WL_IDbFileData;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE;
    fileInfo: WL_IDbFileData;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE;
    location: WL_IDbLocationShared;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_COMMAND_TYPE;
    command: string;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_PTT_TYPE;
    pttData: WL_IDbPttData;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_SERVICE_TYPE;
    servicePayload: WL_IDbServicePayload;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_SWITCH_TYPE;
    switchData?: string;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_WITHDRAW_TYPE;
    withdrawMsgId?: number;
} | {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_UNKNOWN_TYPE;
};
type WL_MsgWithEnvelope<T> = T extends unknown ? WL_MsgBase & T : never;
type WL_IDbMsgData = WL_MsgWithEnvelope<WL_MsgContent>;
type WL_TextMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_TEXT_TYPE;
}>;
type WL_AudioMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_AUDIO_TYPE;
}>;
type WL_MediaMsgData<T extends WL_MediaMsgType = WL_MediaMsgType> = T extends unknown ? WL_MsgBase & {
    msgType: T;
    fileInfo: WL_IDbFileData;
} : never;
type WL_ImageMsgData = WL_MediaMsgData<WL_IDbMsgDataType.WL_DB_MSG_DATA_IMAGE_TYPE>;
type WL_VideoMsgData = WL_MediaMsgData<WL_IDbMsgDataType.WL_DB_MSG_DATA_VIDEO_TYPE>;
type WL_FileMsgData = WL_MediaMsgData<WL_IDbMsgDataType.WL_DB_MSG_DATA_FILE_TYPE>;
type WL_LocationMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_LOCATION_TYPE;
}>;
type WL_PttMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_PTT_TYPE;
}>;
type WL_ServiceMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_SERVICE_TYPE;
}>;
type WL_UnknownMsgData = Extract<WL_IDbMsgData, {
    msgType: WL_IDbMsgDataType.WL_DB_MSG_DATA_UNKNOWN_TYPE;
}>;
interface WL_IDbLocationInfo {
    userId: number;
    clientType: number;
    locationType: number;
    latitude: number;
    longitude: number;
    speed: number;
    altitude: number;
    radius: number;
    timestamp: number;
    direction: number;
}
declare enum WL_IDbNotificationType {
    FRIEND_INVITE_NOTIFICATION = 0,
    FRIEND_ANSWER_NOTIFICATION = 1,
    GROUP_INVITE_NOTIFICATION = 2,
    GROUP_JOIN_NOTIFICATION = 3,
    GROUP_ANSWER_INVITE_NOTIFICATION = 4,
    GROUP_ANSWER_JOIN_NOTIFICATION = 5
}
type WL_IDbNotificationData = WL_GroupInviteInfo | WL_GroupJoinInfo | WL_GroupAnswerJoinInfo | WL_FriendInviteInfo | WL_FriendAnswerInviteInfo;
interface WL_IDbNotification {
    id: number;
    notificationType: WL_IDbNotificationType;
    data: WL_IDbNotificationData;
    createTime: number;
}
declare enum WL_IDbExtensionState {
    EXTENSION_UNBIND = 0,
    EXTENSION_BINDING = 1,
    EXTENSION_BOUND = 2,
    EXTENSION_LOCKED = 3
}
declare enum WL_IDbExtensionType {
    EXTENSION_SLAVE = 0,
    EXTENSION_SUB = 1
}
interface WL_IDbExtension {
    info: WL_IDbExtensionInfo;
    userInfo: WL_IDbUserInfo;
    supervisor: WL_IDbUserInfo;
}
interface WL_IDbExtensionInfo {
    imei: string;
    state: WL_IDbExtensionState;
    productName: string;
    extensionType: WL_IDbExtensionType;
    userId: number;
    supervisorId: number;
    status: number;
    version: string;
    config: string;
    groupLimit: number;
    groupCount: number;
    activeTime: number;
    warrant: number;
    createdTime: number;
}
interface WL_IDbService {
    serviceId: number;
    serviceNum: string;
    serviceType: number;
    serviceClass: number;
    name: string;
    avatar: string;
    intro: string;
    url: string;
    createdTime: number;
}
interface WL_IDbServiceStaff {
    userId: number;
    staffType: number;
    admin: number;
    staffClass: number;
    isOperator: boolean;
    createdTime: number;
}
interface WL_IDbServiceStaffInfo {
    staff: WL_IDbServiceStaff;
    userData: WL_IDbUserInfo;
}
declare enum WL_ServiceStatus {
    SERVICE_STATUS_INIT = 0,
    SERVICE_STATUS_PROCESSING = 1,
    SERVICE_STATUS_TERMINATE = 2,
    SERVICE_STATUS_FINISH = 3,
    SERVICE_STATUS_DISPATCH_TIMEOUT = 4,
    SERVICE_STATUS_MSG_TIMEOUT = 5,
    SERVICE_STATUS_STAFF_MISSING = 6
}
type WL_IDbServiceSession = {
    serviceId: number;
    customerId: number;
    staffIds: number[];
    serviceStatus: WL_ServiceStatus;
    createdTime: number;
    updatedTime: number;
};
type WL_IDbServiceSessionRecord = WL_IDbServiceSession & {
    sessionId: string;
};
interface WL_IDbServiceSessionInfo {
    service: WL_IDbService;
    customer: WL_IDbUserInfo | undefined;
    staffs: WL_IDbServiceStaffInfo[];
    serviceSession: WL_IDbServiceSession;
}
declare function isFileData(value: unknown): value is WL_IDbFileData;
declare function isLocationShared(value: unknown): value is WL_IDbLocationShared;
declare function isAudioData(value: unknown): value is WL_IDbAudioData;
declare function isPttData(value: unknown): value is WL_IDbPttData;
export { WL_IDbSettingID, type WL_IDbSetting, WL_IDbSessionStatus, type WL_IDbSession, type WL_IDbSessionExtra, type WL_Profile, type WL_ProfileResolver, type WL_GroupProfileResolver, type WL_SessionProfileUpdate, type WL_SessionProfileResolver, WL_IDbSessionType, isIndividualSessionType, isGroupSessionType, isServiceSessionType, applySessionExtraProfile, inheritSessionProfile, type WL_IDbSessionSetting, type WL_IDbUserInfo, type WL_IDbSessionSettingParams, WL_IDbGroupType, WL_IDbGroupPublicType, WL_IDbGroupAuthType, WL_IDbMemberType, type WL_IDbGroup, WL_IDbMemberStatus, type WL_IDbMemberInfo, type WL_IDbGroupMember, WL_IDbFriendStatus, type WL_IDbFriendInfo, type WL_IDbFriend, WL_IDbMsgDataType, WL_IDbMsgDataStatus, type WL_IDbAudioData, type WL_IDbFileData, type WL_IDbLocationShared, type WL_IDbServicePayload, type WL_IDbPttData, isFileData, isLocationShared, isAudioData, isPttData, type WL_MsgBase, type WL_MediaMsgType, type WL_MsgContent, type WL_IDbMsgData, type WL_TextMsgData, type WL_AudioMsgData, type WL_MediaMsgData, type WL_ImageMsgData, type WL_VideoMsgData, type WL_FileMsgData, type WL_LocationMsgData, type WL_PttMsgData, type WL_ServiceMsgData, type WL_UnknownMsgData, type WL_IDbLocationInfo, WL_IDbNotificationType, type WL_IDbNotification, type WL_IDbExtension, type WL_IDbExtensionInfo, WL_IDbExtensionState, type WL_IDbService, type WL_IDbServiceStaff, type WL_IDbServiceSession, type WL_IDbServiceSessionRecord, WL_ServiceStatus, type WL_IDbServiceStaffInfo, type WL_IDbServiceSessionInfo, WL_IDbExtensionType, };
