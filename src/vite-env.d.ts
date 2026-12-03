/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_GOOGLE_API_KEY?: string;
  readonly VITE_GOOGLE_APP_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace google {
  namespace accounts {
    namespace oauth2 {
      function initTokenClient(config: {
        client_id: string;
        scope: string;
        callback?: (response: TokenResponse) => void;
      }): TokenClient;
      interface TokenClient {
        callback: (response: TokenResponse) => void;
        requestAccessToken(options?: { prompt?: string }): void;
      }
      interface TokenResponse {
        access_token?: string;
        expires_in?: number;
        error?: string;
        error_description?: string;
      }
    }
  }
  namespace picker {
    const ViewId: { FOLDERS: string; DOCS: string };
    const Action: { PICKED: string; CANCEL: string };
    const Document: { ID: string; NAME: string };
    class DocsView {
      constructor(viewId?: string);
      setIncludeFolders(value: boolean): DocsView;
      setSelectFolderEnabled(value: boolean): DocsView;
      setMimeTypes(value: string): DocsView;
    }
    class PickerBuilder {
      addView(view: DocsView): PickerBuilder;
      setOAuthToken(token: string): PickerBuilder;
      setDeveloperKey(key: string): PickerBuilder;
      setAppId(id: string): PickerBuilder;
      setCallback(cb: (data: Record<string, unknown>) => void): PickerBuilder;
      build(): { setVisible(visible: boolean): void };
    }
  }
}

declare const gapi: {
  load(name: string, callback: () => void): void;
};
