interface WL_UploadResult {
    statusCode: number;
    statusMessage: string;
    remoteUrl: string;
}
declare class AliOssHelper {
    private uploadSeq;
    private expireTimeout;
    private isUploading;
    private uploadingQueue;
    private static instance;
    private cacheClient;
    private avatarClient;
    private inited;
    constructor();
    static getInstance(): AliOssHelper;
    private getKeysFromServer;
    init(): Promise<boolean>;
    private getUploadUrl;
    private rejectQueuedUploads;
    private finishUpload;
    private processUploadData;
    uploadToCache(senderId: number, sessionId: string, sessionType: number, fileName: string, fileData: File): Promise<WL_UploadResult>;
    uploadToAvatar(userId: number, group: boolean, imageData: Blob, width: number, height: number): Promise<WL_UploadResult>;
}
export { AliOssHelper };
