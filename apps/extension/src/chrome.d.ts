// The few extension APIs pass1 uses, typed by hand instead of adding @types/chrome. Each matches
// Chrome's documentation (developer.chrome.com/docs/extensions/reference/api). Firefox offers
// the same calls under `chrome` too.

declare namespace chrome {
  namespace storage {
    interface StorageArea {
      get(keys: string | string[]): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
    }
    /** Kept on disk, until the extension is removed. */
    const local: StorageArea;
    /** Kept in memory only; gone when the browser quits. Only the extension's own pages can read it. */
    const session: StorageArea;
  }

  namespace permissions {
    function request(permissions: { origins: string[] }): Promise<boolean>;
    function remove(permissions: { origins: string[] }): Promise<boolean>;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
    }
    function query(queryInfo: { active: boolean; currentWindow: boolean }): Promise<Tab[]>;
  }

  namespace scripting {
    interface InjectionResult<T> {
      result?: T;
    }
    function executeScript<Args extends unknown[], Result>(injection: {
      target: { tabId: number; allFrames?: boolean };
      func: (...args: Args) => Result;
      args: Args;
    }): Promise<InjectionResult<Awaited<Result>>[]>;
  }

  namespace alarms {
    interface Alarm {
      name: string;
    }
    function create(name: string, info: { when: number }): Promise<void>;
    function clear(name: string): Promise<boolean>;
    const onAlarm: { addListener(callback: (alarm: Alarm) => void): void };
  }

  namespace idle {
    type IdleState = "active" | "idle" | "locked";
    const onStateChanged: { addListener(callback: (state: IdleState) => void): void };
  }

  namespace runtime {
    function getManifest(): { version: string };
  }
}
