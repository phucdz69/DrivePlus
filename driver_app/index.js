// Khởi tạo môi trường Expo Winter và đảm bảo globalThis.expo sẵn sàng trước khi Expo.fx nạp expo-asset
// (ngăn lỗi "[runtime not ready]: Cannot read property 'EventEmitter' of undefined" trên Android Bridgeless/Expo Go).
require('expo/build/winter');

const RN = require('react-native');

if (RN.Platform?.OS !== 'web' && typeof globalThis.expo === 'undefined') {
  try {
    RN.TurboModuleRegistry?.get?.('ExpoModulesCore')?.installModules?.();
  } catch {
    // Sẽ dùng fallback bên dưới nếu Bridgeless ReactInstance chưa sẵn sàng ở tick đầu
  }

  if (typeof globalThis.expo === 'undefined') {
    class BootstrapEventEmitter {
      addListener(eventName, listener) {
        if (!this.listeners) this.listeners = new Map();
        if (!this.listeners.has(eventName)) this.listeners.set(eventName, new Set());
        const prev = this.listenerCount(eventName);
        this.listeners.get(eventName).add(listener);
        if (prev === 0 && this.listenerCount(eventName) === 1) this.startObserving(eventName);
        return { remove: () => this.removeListener(eventName, listener) };
      }
      removeListener(eventName, listener) {
        const removed = this.listeners?.get(eventName)?.delete(listener);
        if (this.listenerCount(eventName) === 0 && removed) this.stopObserving(eventName);
      }
      removeAllListeners(eventName) {
        const prev = this.listenerCount(eventName);
        this.listeners?.get(eventName)?.clear();
        if (prev > 0) this.stopObserving(eventName);
      }
      emit(eventName, ...args) {
        const list = new Set(this.listeners?.get(eventName));
        list.forEach((fn) => {
          try {
            fn(...args);
          } catch (e) {
            console.error(e);
          }
        });
      }
      listenerCount(eventName) {
        return this.listeners?.get(eventName)?.size ?? 0;
      }
      startObserving() {}
      stopObserving() {}
    }

    class BootstrapNativeModule extends BootstrapEventEmitter {}
    class BootstrapSharedObject extends BootstrapEventEmitter {
      release() {}
    }
    class BootstrapSharedRef extends BootstrapSharedObject {
      nativeRefType = 'unknown';
    }

    const fallbackExpo = {
      EventEmitter: BootstrapEventEmitter,
      NativeModule: BootstrapNativeModule,
      SharedObject: BootstrapSharedObject,
      SharedRef: BootstrapSharedRef,
      modules: {},
      __isBootstrapFallback: true,
    };

    Object.defineProperty(globalThis, 'expo', {
      value: fallbackExpo,
      configurable: true,
      writable: true,
      enumerable: true,
    });

    setTimeout(() => {
      if (!globalThis.expo?.__isBootstrapFallback) return;
      try {
        delete globalThis.expo;
        RN.TurboModuleRegistry?.get?.('ExpoModulesCore')?.installModules?.();
      } catch {
        // Giữ fallback nếu môi trường hiện tại không hỗ trợ native JSI ExpoModulesCore
      }
      if (typeof globalThis.expo === 'undefined') {
        Object.defineProperty(globalThis, 'expo', {
          value: fallbackExpo,
          configurable: true,
          writable: true,
          enumerable: true,
        });
      }
    }, 0);
  }
}

require('expo/AppEntry');
