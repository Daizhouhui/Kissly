/**
 * WebDAV provider preset pure data: brand names and connection values only.
 *
 * Pure-data constraint: no runtime logic, no branching/computation, no imports.
 * - `name` keeps the original brand name and is not translated.
 * - `url` / `helpUrl` are connection values, not catalog copy.
 * - The remaining fields hold three-language catalog keys; their copy lives in
 *   the `sync.provider.<id>.*` section of `src/core/i18n.ts` and is resolved by
 *   the consuming layer.
 *
 * This file holds no translated UI copy, so no CJK lint exemption is required.
 */

export type WebdavProvider = {
  id: string;
  /** Brand name kept as-is; not translated. */
  name: string;
  url: string;
  helpUrl: string;
  /** Three-language catalog key: username placeholder. */
  userPlaceholder: string;
  /** Three-language catalog key: password label. */
  passwordLabel: string;
  /** Three-language catalog key: password placeholder. */
  passwordPlaceholder: string;
  /** Three-language catalog key: help button label. */
  helpLabel: string;
  /** Optional three-language catalog key: supplementary note. */
  note?: string;
};

export const WEBDAV_PROVIDERS: WebdavProvider[] = [
  {
    id: 'jianguoyun',
    name: '坚果云',
    url: 'https://dav.jianguoyun.com/dav/',
    helpUrl: 'https://www.jianguoyun.com/#/safety',
    userPlaceholder: 'sync.provider.jianguoyun.userPlaceholder',
    passwordLabel: 'sync.provider.jianguoyun.passwordLabel',
    passwordPlaceholder: 'sync.provider.jianguoyun.passwordPlaceholder',
    helpLabel: 'sync.provider.jianguoyun.helpLabel',
  },
  {
    id: '123pan',
    name: '123云盘',
    url: 'https://webdav.123pan.cn/webdav',
    helpUrl: 'https://www.123pan.com/thirdPartyMount',
    userPlaceholder: 'sync.provider.123pan.userPlaceholder',
    passwordLabel: 'sync.provider.123pan.passwordLabel',
    passwordPlaceholder: 'sync.provider.123pan.passwordPlaceholder',
    helpLabel: 'sync.provider.123pan.helpLabel',
    note: 'sync.provider.123pan.note',
  },
  {
    id: 'ctfile',
    name: '城通网盘',
    url: 'https://webdav.ctfile.com/',
    helpUrl: 'https://www.ctfile.com/',
    userPlaceholder: 'sync.provider.ctfile.userPlaceholder',
    passwordLabel: 'sync.provider.ctfile.passwordLabel',
    passwordPlaceholder: 'sync.provider.ctfile.passwordPlaceholder',
    helpLabel: 'sync.provider.ctfile.helpLabel',
    note: 'sync.provider.ctfile.note',
  },
  {
    id: 'koofr',
    name: 'Koofr',
    url: 'https://app.koofr.net/dav/Koofr',
    helpUrl: 'https://app.koofr.net',
    userPlaceholder: 'sync.provider.koofr.userPlaceholder',
    passwordLabel: 'sync.provider.koofr.passwordLabel',
    passwordPlaceholder: 'sync.provider.koofr.passwordPlaceholder',
    helpLabel: 'sync.provider.koofr.helpLabel',
  },
  {
    id: 'pcloud',
    name: 'pCloud',
    url: 'https://webdav.pcloud.com',
    helpUrl: 'https://help.pcloud.com/article/webdav',
    userPlaceholder: 'sync.provider.pcloud.userPlaceholder',
    passwordLabel: 'sync.provider.pcloud.passwordLabel',
    passwordPlaceholder: 'sync.provider.pcloud.passwordPlaceholder',
    helpLabel: 'sync.provider.pcloud.helpLabel',
    note: 'sync.provider.pcloud.note',
  },
  {
    id: 'infinicloud',
    name: 'InfiniCLOUD',
    url: 'https://your-node.infini-cloud.net/dav/',
    helpUrl: 'https://infini-cloud.net/en/support_service_aboutwebdav.html',
    userPlaceholder: 'sync.provider.infinicloud.userPlaceholder',
    passwordLabel: 'sync.provider.infinicloud.passwordLabel',
    passwordPlaceholder: 'sync.provider.infinicloud.passwordPlaceholder',
    helpLabel: 'sync.provider.infinicloud.helpLabel',
    note: 'sync.provider.infinicloud.note',
  },
];
