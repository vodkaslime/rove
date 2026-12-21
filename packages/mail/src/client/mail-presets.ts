export type MailPresetId = 'qq' | 'netease' | 'custom'

export interface MailServerPreset {
  id: MailPresetId
  label: string
  hint: string
  domains: readonly string[]
  imapHost: string
  smtpHost: string
}

export const mailPresets: Record<MailPresetId, MailServerPreset> = {
  qq: {
    id: 'qq',
    label: 'QQ Mail',
    hint: 'Use the authorization code from QQ Mail settings.',
    domains: ['qq.com', 'foxmail.com'],
    imapHost: 'imap.qq.com',
    smtpHost: 'smtp.qq.com',
  },
  netease: {
    id: 'netease',
    label: '163 / NetEase Mail',
    hint: 'Use the authorization code from NetEase Mail settings.',
    domains: ['163.com', '126.com', 'yeah.net'],
    imapHost: 'imap.163.com',
    smtpHost: 'smtp.163.com',
  },
  custom: {
    id: 'custom',
    label: 'Other IMAP / SMTP',
    hint: 'Enter the server details supplied by your mail provider.',
    domains: [],
    imapHost: '',
    smtpHost: '',
  },
}

function domainOf(value: string) {
  const text = value.trim().toLowerCase().replace(/^.*@/, '')
  return text.split(':', 1)[0]!.replace(/^imap\.|^smtp\./, '')
}

export function detectMailPreset(value: string): MailPresetId {
  const domain = domainOf(value)
  if (mailPresets.qq.domains.some(item => domain === item || domain.endsWith(`.${item}`))) return 'qq'
  if (mailPresets.netease.domains.some(item => domain === item || domain.endsWith(`.${item}`))) return 'netease'
  return 'custom'
}

export function presetForAccount(email: string, host = ''): MailPresetId {
  const fromEmail = detectMailPreset(email)
  return fromEmail === 'custom' ? detectMailPreset(host) : fromEmail
}

export function presetEndpoints(id: MailPresetId, email: string) {
  const preset = mailPresets[id]
  if (id !== 'netease') return preset
  const domain = domainOf(email)
  if (domain === '126.com') return { ...preset, imapHost: 'imap.126.com', smtpHost: 'smtp.126.com' }
  if (domain === 'yeah.net') return { ...preset, imapHost: 'imap.yeah.net', smtpHost: 'smtp.yeah.net' }
  return preset
}
