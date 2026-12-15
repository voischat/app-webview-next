import type { WL_IDbFileData, WL_MediaMsgType, WL_MsgContent } from '../database/db-data';
declare function createMediaMsgContent(msgType: WL_MediaMsgType, fileInfo: WL_IDbFileData): WL_MsgContent;
export { createMediaMsgContent };
