export const HOST_VERSION = '1.0.0';
export const HOST_TAG = `agent-host-v${HOST_VERSION}`;
export const HOST_PACKAGE_URL = `https://github.com/Berbadov/kriko/releases/download/${HOST_TAG}/kriko-agent-host-${HOST_VERSION}.tgz`;
export const HOST_SOURCE_URL = `https://github.com/Berbadov/kriko/tree/${HOST_TAG}/extension/native-host`;
export const STORE_EXTENSION_ID = 'bdifnaggafjokndlpjgmlfappcoehdjb';

export function installCommand(extensionId: string | undefined): string {
  const extra = extensionId && /^[a-p]{32}$/.test(extensionId) && extensionId !== STORE_EXTENSION_ID ? ` --extension-id ${extensionId}` : '';
  return `npx ${HOST_PACKAGE_URL} install${extra}`;
}

export const UNINSTALL_COMMAND = `npx ${HOST_PACKAGE_URL} uninstall`;
