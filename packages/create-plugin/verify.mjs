import { fileURLToPath } from 'node:url'
import { verifyTemplate } from './sdk.mjs'
await verifyTemplate(fileURLToPath(new URL('.', import.meta.url)))
