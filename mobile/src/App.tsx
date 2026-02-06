import React, { useCallback, useMemo, useRef, useState, useEffect } from 'react';
import { SafeAreaView, View, Text, Platform, Alert } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as LocalAuthentication from 'expo-local-authentication';
import { WebView } from 'react-native-webview';
import * as Notifications from 'expo-notifications';

const WEB_URL = Platform.select({
  ios: 'https://vocal-sorbet-3d5401.netlify.app/',
  android: 'https://vocal-sorbet-3d5401.netlify.app/',
  default: 'https://vocal-sorbet-3d5401.netlify.app/'
});

export default function App() {
  const webRef = useRef<WebView>(null);
  const [lastMessage, setLastMessage] = useState<string>('');

  const injectReceive = useCallback((type: string, payload: any) => {
    const js = `window.DevveBridge && window.DevveBridge.receive(${JSON.stringify(JSON.stringify({ type, payload }))}); true;`;
    webRef.current?.injectJavaScript(js);
  }, []);

  useEffect(() => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    (async () => {
      const { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') {
        await Notifications.requestPermissionsAsync();
      }
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Default',
          importance: Notifications.AndroidImportance.DEFAULT,
        });
      }
    })();
  }, []);

  const handleBiometric = useCallback(async (requestId: string, ctx?: string) => {
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      if (!hasHardware) throw new Error('No biometric hardware');
      const supported = await LocalAuthentication.supportedAuthenticationTypesAsync();
      if (!supported || supported.length === 0) throw new Error('No supported biometrics');
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!enrolled) throw new Error('No biometrics enrolled');
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Authenticate', fallbackLabel: 'Use Passcode' });
      if (result.success) {
        injectReceive('biometric:result', { requestId, success: true, data: { type: supported[0], ctx } });
      } else {
        injectReceive('biometric:result', { requestId, success: false, error: result.error || 'Authentication failed' });
      }
    } catch (err: any) {
      injectReceive('biometric:result', { requestId, success: false, error: String(err?.message || err) });
    }
  }, [injectReceive]);

  const onMessage = useCallback((event: any) => {
    try {
      const data = JSON.parse(event?.nativeEvent?.data ?? '{}');
      setLastMessage(JSON.stringify(data));
      const { type, payload } = data;
      if (type === 'biometric:request') {
        handleBiometric(payload?.requestId, payload?.ctx);
      } else if (type === 'notification:show') {
        const title = payload?.title ?? 'Notification';
        const body = payload?.message ?? '';
        Notifications.scheduleNotificationAsync({
          content: { title, body },
          trigger: null,
        }).catch(() => Alert.alert(title, body));
      }
    } catch (_) {}
  }, [handleBiometric]);

  const injectedJavaScript = useMemo(() => `window.__RN_WEBVIEW__ = true; true;`, []);

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <StatusBar style="auto" />
      <View style={{ flex: 1 }}>
        <WebView
          ref={webRef}
          source={{ uri: WEB_URL as string }}
          onMessage={onMessage}
          injectedJavaScript={injectedJavaScript}
          javaScriptEnabled
          originWhitelist={["*"]}
          allowsInlineMediaPlayback
          mixedContentMode="always"
        />
      </View>
    </SafeAreaView>
  );
}
