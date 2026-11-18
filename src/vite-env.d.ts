/// <reference types="vite/client" />

declare module '*.png' {
  const assetUrl: string;
  export default assetUrl;
}
