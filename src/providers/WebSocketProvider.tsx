import { useEffect, useRef, useState, useCallback } from 'react';
import { useAuthStore } from '../store/auth';
import { isTokenExpired, tokenRefreshManager, tokenStorage } from '../utils/token';
import { WebSocketContext, type MessageHandler, type WSMessage } from './WebSocketContext';
import { WS } from '../config/constants';

// Re-export for backward compatibility
export type { WSMessage } from './WebSocketContext';

const isDev = import.meta.env.DEV;

function buildWebSocketUrl(accessToken: string): string {
  const apiUrl = String(import.meta.env.VITE_API_URL || '/api').trim();
  const windowWsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  const withToken = (base: string) => `${base}?token=${encodeURIComponent(accessToken)}`;

  if (apiUrl.startsWith('http://') || apiUrl.startsWith('https://')) {
    try {
      const api = new URL(apiUrl);
      const wsProtocol = api.protocol === 'https:' ? 'wss:' : 'ws:';
      const basePath = api.pathname.replace(/\/+$/, '');
      const wsPath = basePath.endsWith('/cabinet') ? `${basePath}/ws` : `${basePath}/cabinet/ws`;
      return withToken(`${wsProtocol}//${api.host}${wsPath}`);
    } catch {
      // fall through to relative-path handling
    }
  }

  const normalizedBasePath = `/${apiUrl}`.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  const wsPath = normalizedBasePath.endsWith('/cabinet')
    ? `${normalizedBasePath}/ws`
    : `${normalizedBasePath}/cabinet/ws`;
  return withToken(`${windowWsProtocol}//${window.location.host}${wsPath}`);
}

export function WebSocketProvider({ children }: { children: React.ReactNode }) {
  const storeAccessToken = useAuthStore((state) => state.accessToken);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const hasToken = Boolean(storeAccessToken);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const reconnectAttemptsRef = useRef(0);
  // A 1008 close triggers one token refresh per connection cycle. The budget is
  // restored only after the server confirms the session with a `connected`
  // message: the backend accepts the socket before closing it with 1008, so
  // `onopen` alone does not mean the token was accepted.
  const authRetryUsedRef = useRef(false);
  // Bumped on cleanup so async token work started by a stale connect() is dropped.
  const generationRef = useRef(0);
  const connectRef = useRef<(forceRefresh?: boolean) => void>(() => {});

  // Store message handlers
  const handlersRef = useRef<Set<MessageHandler>>(new Set());

  const cleanup = useCallback(() => {
    generationRef.current++;
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (pingIntervalRef.current) {
      clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const scheduleReconnect = useCallback(() => {
    if (reconnectAttemptsRef.current >= WS.MAX_RECONNECT_ATTEMPTS) {
      return;
    }
    const delay = Math.min(1000 * 2 ** reconnectAttemptsRef.current, WS.MAX_RECONNECT_DELAY_MS);
    if (isDev)
      console.log(`[WS] Reconnecting in ${delay}ms (attempt ${reconnectAttemptsRef.current + 1})`);

    reconnectTimeoutRef.current = setTimeout(() => {
      reconnectTimeoutRef.current = null;
      reconnectAttemptsRef.current++;
      connectRef.current();
    }, delay);
  }, []);

  const openSocket = useCallback(
    (token: string) => {
      const wsUrl = buildWebSocketUrl(token);
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (isDev) console.log('[WS] Connected');
          setIsConnected(true);

          // Setup ping interval (every 25 seconds)
          pingIntervalRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, WS.PING_INTERVAL_MS);
        };

        ws.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data);
            if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
              if (isDev) console.warn('[WS] Invalid message format:', parsed);
              return;
            }
            const message = parsed as WSMessage;

            // The server sends `connected` only after the token was accepted.
            if (message.type === 'connected') {
              reconnectAttemptsRef.current = 0;
              authRetryUsedRef.current = false;
              return;
            }

            // Ignore pong messages
            if (message.type === 'pong') {
              return;
            }

            // Notify all subscribers
            handlersRef.current.forEach((handler) => {
              try {
                handler(message);
              } catch (e) {
                if (isDev) console.error('[WS] Handler error:', e);
              }
            });
          } catch (e) {
            if (isDev) console.error('[WS] Failed to parse message:', e);
          }
        };

        ws.onclose = (event) => {
          if (isDev) console.log('[WS] Disconnected:', event.code, event.reason);
          // A socket replaced by a newer connect() must not touch the new one.
          if (wsRef.current !== ws) {
            return;
          }
          setIsConnected(false);

          if (pingIntervalRef.current) {
            clearInterval(pingIntervalRef.current);
            pingIntervalRef.current = null;
          }

          // 1008 = Policy Violation: the token was rejected (usually expired, but
          // the backend also answers 1008 when it briefly fails to verify a valid
          // token). Refresh it once and reconnect right away; further 1008s in
          // the same cycle go through the regular bounded backoff.
          if (event.code === 1008 && !authRetryUsedRef.current) {
            authRetryUsedRef.current = true;
            if (isDev) console.log('[WS] Auth rejected, refreshing token');
            connectRef.current(true);
            return;
          }

          // Attempt to reconnect if not closed intentionally
          if (event.code !== 1000) {
            scheduleReconnect();
          }
        };

        ws.onerror = (error) => {
          if (isDev) console.error('[WS] Error:', error);
        };
      } catch (e) {
        if (isDev) console.error('[WS] Failed to connect:', e);
      }
    },
    [scheduleReconnect],
  );

  const connect = useCallback(
    (forceRefresh = false) => {
      if (!isAuthenticated || !hasToken) {
        return;
      }

      // Don't reconnect if already connected
      if (!forceRefresh && wsRef.current?.readyState === WebSocket.OPEN) {
        return;
      }

      cleanup();

      // Read the token on every attempt: the HTTP layer refreshes it in
      // `tokenStorage` only, so the auth store may still hold an outdated one.
      const current = tokenStorage.getAccessToken() || useAuthStore.getState().accessToken;
      const canRefresh = Boolean(tokenStorage.getRefreshToken());
      if (!forceRefresh && current && (!canRefresh || !isTokenExpired(current))) {
        openSocket(current);
        return;
      }
      if (!canRefresh) {
        return;
      }

      const generation = generationRef.current;
      tokenRefreshManager.refreshAccessToken().then(
        (token) => {
          if (generation !== generationRef.current) {
            return;
          }
          if (token) {
            openSocket(token);
            return;
          }
          // Refresh failed. Only an explicit refusal of the refresh token
          // (401/403) stops reconnecting; anything else (5xx, network) may be
          // temporary and goes through the bounded backoff.
          if (tokenRefreshManager.lastFailureWasRejection) {
            if (isDev) console.log('[WS] Refresh token rejected, not reconnecting');
            return;
          }
          scheduleReconnect();
        },
        () => {
          if (generation === generationRef.current) {
            scheduleReconnect();
          }
        },
      );
    },
    [isAuthenticated, hasToken, cleanup, openSocket, scheduleReconnect],
  );

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  // Connect when authenticated. The store token changes only on login or
  // session bootstrap (not on refresh), so a new session reconnects here.
  useEffect(() => {
    if (isAuthenticated && storeAccessToken) {
      reconnectAttemptsRef.current = 0;
      authRetryUsedRef.current = false;
      connect();
    } else {
      cleanup();
      setIsConnected(false);
    }

    return cleanup;
  }, [isAuthenticated, storeAccessToken, connect, cleanup]);

  // Subscribe function for components
  const subscribe = useCallback((handler: MessageHandler) => {
    handlersRef.current.add(handler);

    // Return unsubscribe function
    return () => {
      handlersRef.current.delete(handler);
    };
  }, []);

  return (
    <WebSocketContext.Provider value={{ isConnected, subscribe }}>
      {children}
    </WebSocketContext.Provider>
  );
}
