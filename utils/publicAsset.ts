const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export function getBaseUrl(): string {
  const raw = viteEnv?.BASE_URL || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function isStaticWebDemo(): boolean {
  return viteEnv?.VITE_STATIC_DEMO === '1';
}

export function resolvePublicAsset(assetPath: string): string {
  const clean = assetPath.replace(/^\/+/, '');
  return `${getBaseUrl()}${clean}`;
}
