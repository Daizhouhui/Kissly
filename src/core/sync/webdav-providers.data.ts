/**
 * WebDAV 厂商预设纯数据：静态品牌名、接入地址、占位符与帮助说明。
 *
 * 纯数据约束：无运行时逻辑、无分支/计算、不依赖其它模块；品牌名保留原名不翻译。
 * 本文件为 Q7 core CJK 门禁的纯数据豁免候选：建议在 eslint ignores 中精确豁免
 * `src/core/sync/webdav-providers.data.ts`（理由：静态预设文案集中存放，供后续按
 * catalog key 走三语翻译；当前作为 zh-CN 预设数据原样保留）。
 */

export type WebdavProvider = {
  id: string;
  name: string;
  url: string;
  usernamePlaceholder: string;
  passwordLabel: string;
  passwordPlaceholder: string;
  helpUrl: string;
  helpLabel: string;
  note?: string;
};

export const WEBDAV_PROVIDERS: WebdavProvider[] = [
  {
    id: 'jianguoyun',
    name: '坚果云',
    url: 'https://dav.jianguoyun.com/dav/',
    usernamePlaceholder: '坚果云注册邮箱',
    passwordLabel: '应用密码',
    passwordPlaceholder: '第三方应用密码',
    helpUrl: 'https://www.jianguoyun.com/#/safety',
    helpLabel: '打开坚果云生成应用密码',
  },
  {
    id: '123pan',
    name: '123云盘',
    url: 'https://webdav.123pan.cn/webdav',
    usernamePlaceholder: '123云盘账号',
    passwordLabel: '应用密码',
    passwordPlaceholder: '第三方挂载应用密码',
    helpUrl: 'https://www.123pan.com/thirdPartyMount',
    helpLabel: '打开 123 云盘生成挂载密码',
    note: '在「第三方挂载」里生成应用密码，服务器地址保持 /webdav 路径。',
  },
  {
    id: 'ctfile',
    name: '城通网盘',
    url: 'https://webdav.ctfile.com/',
    usernamePlaceholder: '城通网盘账号',
    passwordLabel: '账号密码',
    passwordPlaceholder: '城通网盘登录密码',
    helpUrl: 'https://www.ctfile.com/',
    helpLabel: '打开城通网盘获取 WebDAV 信息',
    note: '城通 WebDAV 条款不支持同步/备份，地址也可能需要补全个人专属路径。',
  },
  {
    id: 'koofr',
    name: 'Koofr',
    url: 'https://app.koofr.net/dav/Koofr',
    usernamePlaceholder: 'Koofr 登录邮箱',
    passwordLabel: '应用密码',
    passwordPlaceholder: '应用专用密码',
    helpUrl: 'https://app.koofr.net',
    helpLabel: '打开 Koofr 生成应用密码',
  },
  {
    id: 'pcloud',
    name: 'pCloud',
    url: 'https://webdav.pcloud.com',
    usernamePlaceholder: 'pCloud 登录邮箱',
    passwordLabel: '账号密码',
    passwordPlaceholder: 'pCloud 登录密码',
    helpUrl: 'https://help.pcloud.com/article/webdav',
    helpLabel: '查看 pCloud WebDAV 设置',
    note: '欧洲区账号请把地址改为 https://ewebdav.pcloud.com。',
  },
  {
    id: 'infinicloud',
    name: 'InfiniCLOUD',
    url: 'https://你的节点.infini-cloud.net/dav/',
    usernamePlaceholder: 'InfiniCLOUD 用户 ID',
    passwordLabel: '应用密码',
    passwordPlaceholder: '外部应用连接密码',
    helpUrl: 'https://infini-cloud.net/en/support_service_aboutwebdav.html',
    helpLabel: '查看 InfiniCLOUD WebDAV 设置',
    note: '每个账号的节点地址不同，请把「你的节点」替换为 My Page 显示的地址。',
  },
];
