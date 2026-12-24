import { useEffect, useRef, useState } from 'react';

import { KOOFIR_WEBDAV_URL } from '@/src/core/defaults';
import { tr } from '@/src/core/i18n';
import { getSecret, setSecret, webdavProfileSecretName } from '@/src/core/secrets';
import { useAppStore } from '@/src/core/store';
import { syncNow, testWebdav } from '@/src/core/sync';
import {
  findMatchingWebdavProfile,
  loadWebdavProfiles,
  newWebdavProfileId,
  saveWebdavProfiles,
  upsertWebdavProfile,
  webdavServerUrlError,
  type WebdavSavedProfile,
} from '@/src/core/webdavProfiles';
import { findWebdavProvider, webdavProfileNameFor } from '@/src/core/webdavProviders';
import { appAlert as Alert } from '@/src/ui/app-alert';
import { toast } from '@/src/ui/app-toast';

/**
 * WebDAV 设置页的表单状态机：本地输入、SecureStore 密码回填、已保存配置的
 * 切换/清空、测试连接与立即同步。页面只负责把字段和按钮渲染出来。
 */
export function useWebdavForm() {
  const settings = useAppStore((state) => state.settings);
  const patchSettings = useAppStore((state) => state.patchSettings);
  const hydrated = useAppStore((state) => state.hydrated);

  const [url, setUrl] = useState(settings.webdav.url || KOOFIR_WEBDAV_URL);
  const [username, setUsername] = useState(settings.webdav.username);
  const [password, setPassword] = useState(settings.webdav.password);
  const [folder, setFolder] = useState(settings.webdav.folder || 'Kissly');
  const [enabled, setEnabled] = useState(settings.webdav.enabled);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [passwordLoaded, setPasswordLoaded] = useState(
    Boolean(settings.webdav.password)
  );
  const [profiles, setProfiles] = useState<WebdavSavedProfile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState('');
  // The form mounts before AsyncStorage rehydration in some cold-start
  // cases, so initialize from defaults and refill once the saved config
  // arrives. Never overwrite text the user is currently editing.
  const formEdited = useRef(false);
  const profilesLoaded = useRef(false);

  const activeProvider = findWebdavProvider(url);
  const currentSavedProfile =
    profiles.find((profile) => profile.id === selectedProfileId) ??
    findMatchingWebdavProfile(profiles, { url, username, folder });

  /** 用户动过表单后，后续的 settings 回填不再覆盖输入。 */
  const markEdited = () => {
    formEdited.current = true;
  };

  useEffect(() => {
    if (formEdited.current) return;
    setUrl(settings.webdav.url || KOOFIR_WEBDAV_URL);
    setUsername(settings.webdav.username);
    setFolder(settings.webdav.folder || 'Kissly');
    setEnabled(settings.webdav.enabled);
  }, [
    settings.webdav.url,
    settings.webdav.username,
    settings.webdav.folder,
    settings.webdav.enabled,
  ]);

  useEffect(() => {
    if (settings.webdav.password) {
      setPasswordLoaded(true);
      return;
    }
    let active = true;
    getSecret('webdavPassword').then((value) => {
      if (!active) return;
      if (value) setPassword(value);
      setPasswordLoaded(true);
    });
    return () => {
      active = false;
    };
  }, [settings.webdav.password]);

  useEffect(() => {
    if (!hydrated || profilesLoaded.current) return;
    profilesLoaded.current = true;
    let active = true;
    (async () => {
      const list = await loadWebdavProfiles();
      const current = useAppStore.getState().settings.webdav;
      const matched = findMatchingWebdavProfile(list, current);
      if (!active) return;
      setProfiles(list);
      setSelectedProfileId(matched?.id ?? '');
    })();
    return () => {
      active = false;
    };
  }, [hydrated]);

  const persist = async (enabledOverride?: boolean) => {
    // Saving before the SecureStore read completes would overwrite the stored
    // password with the empty initial input.
    if (!passwordLoaded) return;
    const nextConfig = {
      url: url.trim() || KOOFIR_WEBDAV_URL,
      username: username.trim(),
      folder: folder.trim() || 'Kissly',
      enabled: enabledOverride ?? enabled,
    };
    const urlError = webdavServerUrlError(nextConfig.url);
    if (urlError) throw new Error(urlError);
    const existing = findMatchingWebdavProfile(profiles, nextConfig);
    const profile: WebdavSavedProfile = {
      id: existing?.id ?? newWebdavProfileId(),
      name: webdavProfileNameFor(nextConfig.url),
      providerId: findWebdavProvider(nextConfig.url)?.id ?? '',
      url: nextConfig.url,
      username: nextConfig.username,
      folder: nextConfig.folder,
      updatedAt: Date.now(),
    };
    const nextProfiles = upsertWebdavProfile(profiles, profile);
    await setSecret(webdavProfileSecretName(profile.id), password);
    await setSecret('webdavPassword', password);
    await saveWebdavProfiles(nextProfiles);
    setProfiles(nextProfiles);
    setSelectedProfileId(profile.id);
    patchSettings({
      webdav: {
        ...nextConfig,
        password,
      },
    });
    formEdited.current = false;
  };

  const switchProfile = async (profile: WebdavSavedProfile) => {
    const nextPassword = await getSecret(webdavProfileSecretName(profile.id));
    const current = useAppStore.getState().settings.webdav;
    await setSecret('webdavPassword', nextPassword);
    setUrl(profile.url);
    setUsername(profile.username);
    setPassword(nextPassword);
    setFolder(profile.folder);
    setSelectedProfileId(profile.id);
    patchSettings({
      webdav: {
        ...current,
        url: profile.url,
        username: profile.username,
        password: nextPassword,
        folder: profile.folder,
      },
    });
    formEdited.current = false;
  };

  const clearSaved = () => {
    if (!currentSavedProfile) return;
    const profile = currentSavedProfile;
    Alert.alert(
      tr('清空保存？'),
      tr('将删除「{name}」在本机保存的账号和密码，不会删除网盘里的文件。', {
        name: profile.name,
      }),
      [
        { text: tr('取消'), style: 'cancel' },
        {
          text: tr('清空并保存'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const nextProfiles = profiles.filter((item) => item.id !== profile.id);
              await setSecret(webdavProfileSecretName(profile.id), '');
              await setSecret('webdavPassword', '');
              await saveWebdavProfiles(nextProfiles);
              setProfiles(nextProfiles);
              setSelectedProfileId('');
              setUsername('');
              setPassword('');
              setFolder('Kissly');
              setEnabled(false);
              const current = useAppStore.getState().settings.webdav;
              setUrl(current.url);
              patchSettings({
                webdav: {
                  ...current,
                  username: '',
                  password: '',
                  folder: 'Kissly',
                  enabled: false,
                },
              });
              formEdited.current = false;
              toast.success(tr('已清空保存'));
            })().catch((error) => {
              toast.error(
                tr('清空失败：{message}', {
                  message: error instanceof Error ? error.message : String(error),
                })
              );
            });
          },
        },
      ]
    );
  };

  const test = async () => {
    setTesting(true);
    try {
      await testWebdav({
        // Test the same normalized values that "save" would persist, so
        // clearing the field to use the placeholder does not fail the test.
        url: url.trim() || KOOFIR_WEBDAV_URL,
        username: username.trim(),
        password,
        folder: folder.trim() || 'Kissly',
        enabled,
      });
      toast.success(tr('连接成功，WebDAV 目录可以访问'));
    } catch (error) {
      toast.error(
        tr('连接失败：{message}', {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    } finally {
      setTesting(false);
    }
  };

  const runSync = async () => {
    if (!passwordLoaded) return;
    if (!url.trim() || !username.trim() || !password) {
      toast.info(tr('配置不完整，请先填写服务器地址、用户名和密码'));
      return;
    }
    setSyncing(true);
    try {
      await persist(true);
      setEnabled(true);
      const message = await syncNow();
      toast.success(message);
    } catch (error) {
      toast.error(
        tr('同步失败：{message}', {
          message: error instanceof Error ? error.message : String(error),
        })
      );
    } finally {
      setSyncing(false);
    }
  };

  return {
    url,
    setUrl,
    username,
    setUsername,
    password,
    setPassword,
    folder,
    setFolder,
    enabled,
    setEnabled,
    testing,
    syncing,
    passwordLoaded,
    profiles,
    selectedProfileId,
    setSelectedProfileId,
    currentSavedProfile,
    activeProvider,
    markEdited,
    persist,
    switchProfile,
    clearSaved,
    test,
    runSync,
  };
}