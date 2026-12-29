import { forwardRef, useImperativeHandle, useRef, type ComponentType, type Ref } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import {
  WebView as RawWebView,
  type WebViewMessageEvent,
  type WebViewNavigation,
  type WebViewProps,
} from 'react-native-webview';

import { WATCH_ORIGIN_WHITELIST } from './navigation';

type WebViewInstance = InstanceType<typeof RawWebView<object>>;
const WebView = RawWebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<WebViewInstance> }
>;

export type PlayerWebViewHandle = {
  injectJavaScript(script: string): void;
  reload(): void;
};

export type PlayerWebViewProps = {
  uri: string;
  userAgent: string;
  injectedJavaScript: string;
  style?: StyleProp<ViewStyle>;
  onMessage: (event: WebViewMessageEvent) => void;
  onLoadStart: () => void;
  onLoadEnd: () => void;
  onError: (description: string) => void;
  onShouldStartLoadWithRequest: (request: WebViewNavigation) => boolean;
  onContentProcessDidTerminate?: () => void;
  onRenderProcessGone?: () => void;
};

/**
 * The single `react-native-webview` import point of the player module.
 * Everything else talks to the WebView through `PlayerWebViewHandle`.
 */
export const PlayerWebView = forwardRef<PlayerWebViewHandle, PlayerWebViewProps>(
  function PlayerWebView(props, ref) {
    const webRef = useRef<WebViewInstance>(null);
    const {
      uri,
      userAgent,
      injectedJavaScript,
      style,
      onMessage,
      onLoadStart,
      onLoadEnd,
      onError,
      onShouldStartLoadWithRequest,
      onContentProcessDidTerminate,
      onRenderProcessGone,
    } = props;

    useImperativeHandle(
      ref,
      () => ({
        injectJavaScript(script: string) {
          webRef.current?.injectJavaScript(script);
        },
        reload() {
          webRef.current?.reload();
        },
      }),
      [],
    );

    return (
      <WebView
        ref={webRef}
        source={{ uri }}
        style={[styles.webview, style]}
        userAgent={userAgent}
        originWhitelist={[...WATCH_ORIGIN_WHITELIST]}
        injectedJavaScript={injectedJavaScript}
        injectedJavaScriptForMainFrameOnly
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        setSupportMultipleWindows={false}
        onMessage={onMessage}
        onLoadStart={onLoadStart}
        onLoadEnd={onLoadEnd}
        onError={(event) => onError(String(event.nativeEvent.description ?? ''))}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onContentProcessDidTerminate={onContentProcessDidTerminate}
        onRenderProcessGone={onRenderProcessGone}
      />
    );
  },
);

const styles = StyleSheet.create({
  webview: {
    flex: 1,
    backgroundColor: '#000000',
  },
});
