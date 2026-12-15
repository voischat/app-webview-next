interface DevProxyEntry {
    target: string;
    secure: boolean;
    changeOrigin: boolean;
    pathRewrite: Record<string, string>;
}
declare function getDevelopeProxy(): {
    '/v1': {
        target: string;
        secure: false;
        changeOrigin: true;
        pathRewrite: {
            '^/v1': string;
        };
    };
    'https://weilacache.oss-cn-shenzhen.aliyuncs.com': {
        target: string;
        secure: false;
        changeOrigin: true;
        pathRewrite: {
            '^https://weilacache.oss-cn-shenzhen.aliyuncs.com': string;
        };
    };
    'http://weilaavatar.oss-cn-shenzhen.aliyuncs.com': {
        target: string;
        secure: false;
        changeOrigin: true;
        pathRewrite: {
            '^https://weilaavatar.oss-cn-shenzhen.aliyuncs.com': string;
        };
    };
    '/avatar': {
        target: string;
        secure: false;
        changeOrigin: true;
        pathRewrite: {
            '^/avatar': string;
        };
    };
    '/ptt': {
        target: string;
        secure: false;
        changeOrigin: true;
        pathRewrite: {
            '^/ptt': string;
        };
    };
};
