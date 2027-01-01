import net from 'node:net'
import tls from 'node:tls'

export type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
  fromEmail?: string
  fromName?: string
}

export type SendEmailResult = {
  provider: 'resend' | 'brevo-smtp'
  id: string
}

async function sendViaResend(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const fromEmail = input.fromEmail ?? process.env.RESEND_FROM_EMAIL?.trim()
  if (!apiKey || !fromEmail) throw new Error('Resend is not configured')
  const fromName = input.fromName ?? 'Yummy Rybnik'

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${fromName} <${fromEmail}>`,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
    }),
  })
  const payload = (await response.json().catch(() => null)) as { id?: string; message?: string } | null
  if (!response.ok || !payload?.id) {
    throw new Error(`Resend error (${response.status}): ${payload?.message ?? response.statusText}`)
  }
  return { provider: 'resend', id: payload.id }
}

function readSmtpReply(socket: net.Socket | tls.TLSSocket): Promise<{ code: number; lines: string }> {
  return new Promise((resolve, reject) => {
    let buffer = ''
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('utf8')
      const lines = buffer.split(/\r?\n/)
      for (let i = lines.length - 2; i >= 0; i--) {
        const line = lines[i]
        if (/^\d{3} /.test(line)) {
          cleanup()
          resolve({ code: Number(line.slice(0, 3)), lines: buffer.trim() })
          return
        }
      }
    }
    const onError = (err: Error) => {
      cleanup()
      reject(err)
    }
    const onClose = () => {
      cleanup()
      reject(new Error('SMTP connection closed unexpectedly'))
    }
    const cleanup = () => {
      socket.off('data', onData)
      socket.off('error', onError)
      socket.off('close', onClose)
    }
    socket.on('data', onData)
    socket.once('error', onError)
    socket.once('close', onClose)
  })
}

async function smtpCommand(socket: net.Socket | tls.TLSSocket, command: string, expectedCodes: number[]) {
  socket.write(`${command}\r\n`)
  const reply = await readSmtpReply(socket)
  if (!expectedCodes.includes(reply.code)) {
    throw new Error(`SMTP error for "${command.split(' ')[0]}": ${reply.lines}`)
  }
  return reply
}

function encodeMimeHeader(value: string) {
  return /[^\x20-\x7E]/.test(value)
    ? `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
    : value
}

function dotStuff(body: string) {
  return body.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')
}

async function sendViaBrevoSmtp(input: SendEmailInput): Promise<SendEmailResult> {
  const host = process.env.BREVO_SMTP_HOST?.trim() || 'smtp-relay.brevo.com'
  const port = Number(process.env.BREVO_SMTP_PORT?.trim() || '587')
  const user = process.env.BREVO_SMTP_USER?.trim()
  const pass = process.env.BREVO_SMTP_PASS?.trim()
  const fromEmail = input.fromEmail ?? process.env.RESEND_FROM_EMAIL?.trim() ?? 'noreply@yummyrybnik.pl'
  const fromName = input.fromName ?? 'Yummy Rybnik'
  if (!user || !pass) throw new Error('Brevo SMTP credentials missing')

  const plainSocket = net.createConnection({ host, port })
  await new Promise<void>((resolve, reject) => {
    plainSocket.once('connect', () => resolve())
    plainSocket.once('error', reject)
  })

  let activeSocket: net.Socket | tls.TLSSocket = plainSocket
  try {
    const greeting = await readSmtpReply(plainSocket)
    if (greeting.code !== 220) throw new Error(`SMTP greeting failed: ${greeting.lines}`)
    await smtpCommand(plainSocket, 'EHLO yummyrybnik.pl', [250])
    await smtpCommand(plainSocket, 'STARTTLS', [220])

    const tlsSocket = tls.connect({ socket: plainSocket, servername: host })
    await new Promise<void>((resolve, reject) => {
      tlsSocket.once('secureConnect', () => resolve())
      tlsSocket.once('error', reject)
    })
    activeSocket = tlsSocket

    await smtpCommand(tlsSocket, 'EHLO yummyrybnik.pl', [250])
    await smtpCommand(tlsSocket, 'AUTH LOGIN', [334])
    await smtpCommand(tlsSocket, Buffer.from(user, 'utf8').toString('base64'), [334])
    await smtpCommand(tlsSocket, Buffer.from(pass, 'utf8').toString('base64'), [235])

    await smtpCommand(tlsSocket, `MAIL FROM:<${fromEmail}>`, [250])
    await smtpCommand(tlsSocket, `RCPT TO:<${input.to}>`, [250, 251])
    await smtpCommand(tlsSocket, 'DATA', [354])

    const boundary = `yummy-${Date.now()}-${Math.random().toString(16).slice(2)}`
    const messageId = `<${boundary}@yummyrybnik.pl>`
    const mime = [
      `From: ${encodeMimeHeader(fromName)} <${fromEmail}>`,
      `To: <${input.to}>`,
      `Subject: ${encodeMimeHeader(input.subject)}`,
      `Message-ID: ${messageId}`,
      `Date: ${new Date().toUTCString()}`,
      `MIME-Version: 1.0`,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      ``,
      `--${boundary}`,
      `Content-Type: text/plain; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      Buffer.from(input.text, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
      ``,
      `--${boundary}`,
      `Content-Type: text/html; charset=UTF-8`,
      `Content-Transfer-Encoding: base64`,
      ``,
      Buffer.from(input.html, 'utf8').toString('base64').replace(/(.{76})/g, '$1\r\n'),
      ``,
      `--${boundary}--`,
      `.`,
    ].join('\r\n')

    const dataReply = await smtpCommand(tlsSocket, dotStuff(mime), [250])
    await smtpCommand(tlsSocket, 'QUIT', [221]).catch(() => {})
    return { provider: 'brevo-smtp', id: dataReply.lines }
  } finally {
    activeSocket.destroy()
  }
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  let resendError: unknown = null
  if (process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) {
    try {
      return await sendViaResend(input)
    } catch (error) {
      resendError = error
    }
  }
  if (process.env.BREVO_SMTP_USER && process.env.BREVO_SMTP_PASS) {
    return await sendViaBrevoSmtp(input)
  }
  throw resendError instanceof Error ? resendError : new Error('No working email provider configured')
}
