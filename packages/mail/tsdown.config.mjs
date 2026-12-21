import { clientBundle } from '../plugin-tools/client.mjs'

const defineValue = name => process.env[name]?.trim() ? JSON.stringify(process.env[name].trim()) : 'undefined'

export default clientBundle('@rove/mail', ['src/index.ts'], {
  lib: {
    define: {
      __ROVE_GMAIL_CLIENT_ID__: defineValue('ROVE_GMAIL_CLIENT_ID'),
      __ROVE_GMAIL_CLIENT_SECRET__: defineValue('ROVE_GMAIL_CLIENT_SECRET'),
      __ROVE_MICROSOFT_CLIENT_ID__: defineValue('ROVE_MICROSOFT_CLIENT_ID'),
      __ROVE_MICROSOFT_CLIENT_SECRET__: defineValue('ROVE_MICROSOFT_CLIENT_SECRET'),
    },
  },
})
