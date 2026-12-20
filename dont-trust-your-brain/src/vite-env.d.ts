/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full URL of the backend (e.g. https://api.example.com). Empty = same origin. */
  readonly VITE_API_URL?: string;
  /** 'crazygames' for the CrazyGames build; anything else = your own website. */
  readonly VITE_PLATFORM?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
