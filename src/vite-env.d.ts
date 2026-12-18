/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_ENV?: 'development' | 'mock' | 'production';
  readonly VITE_DEFAULT_MOCK?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
