import { KOOFIR_WEBDAV_URL } from './defaults';
import { tr } from './i18n';

/**
 * WebDAV 服务商的预设地址与文案。
 * 之前这些常量、URL 归一化和服务商匹配都写在设置页里，表单状态机搬去 hook
 * 后两边都要用，统一放到 core 里共享。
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
    url: KOOFIR_WEBDAV_URL,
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

export function normalizeServerUrl(value: string) {
  return value.trim().replace(/\/+$/, '');
}

export function findWebdavProvider(url: string) {
  const normalizedUrl = normalizeServerUrl(url);
  return WEBDAV_PROVIDERS.find((provider) => {
    const baseUrl = normalizeServerUrl(provider.url);
    return normalizedUrl === baseUrl || normalizedUrl.startsWith(`${baseUrl}/`);
  });
}

export function webdavProfileNameFor(url: string) {
  const provider = findWebdavProvider(url);
  if (provider) return provider.name;
  try {
    return new URL(url).hostname.replace(/^www\./, '') || tr('自定义 WebDAV');
  } catch {
    return tr('自定义 WebDAV');
  }
}