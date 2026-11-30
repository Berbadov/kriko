#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { serveNativeMessaging } from './native.mjs';

const log = join(homedir(), '.kriko', 'agent-host.log');
const record = (error) => {
  void mkdir(dirname(log), { recursive: true })
    .then(() => writeFile(log, `${new Date().toISOString()} ${error instanceof Error ? error.stack : String(error)}\n`, { flag: 'a' }))
    .catch(() => undefined)
    .finally(() => process.exit(1));
};

process.on('uncaughtException', record);
process.on('unhandledRejection', record);

serveNativeMessaging(process.stdin, process.stdout, { onIdle: () => process.exit(0) });
