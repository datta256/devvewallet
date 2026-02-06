// useEventBridge.js — React hook wrappers around the EventBridge
import { useEffect, useRef } from 'react';
import EventBridge, { on, off, emit, requestBiometric, notify, once } from '../utils/eventBridge';

export function useEvent(eventName, handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => {
    if (!eventName || typeof handlerRef.current !== 'function') return;
    const unsubscribe = on(eventName, (payload) => handlerRef.current(payload));
    return () => unsubscribe && unsubscribe();
  }, [eventName]);
}

export function useBiometricRequests(onResult) {
  useEvent('biometric:result', (payload) => {
    if (typeof onResult === 'function') onResult(payload);
  });
}

export default {
  useEvent,
  useBiometricRequests,
  emit,
  requestBiometric,
  notify,
  once,
  EventBridge
};
