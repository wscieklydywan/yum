'use client'

import { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('[global-error]', error)
  }, [error])

  return (
    <html lang="pl">
      <body
        style={{
          margin: 0,
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f4f1ec',
          color: '#201d1a',
          padding: '24px 20px',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '420px',
            background: '#ffffff',
            border: '1px solid #e5ded6',
            borderRadius: '24px',
            padding: '32px 28px',
            textAlign: 'center',
            boxShadow: '0 12px 40px rgba(32, 29, 26, 0.06)',
            boxSizing: 'border-box',
          }}
        >
          <img
            src="/images/yummy-logo.webp"
            alt="Yummy"
            style={{ height: '42px', width: 'auto', margin: '0 auto', display: 'block' }}
          />
          <h1 style={{ margin: '24px 0 0', fontSize: '24px', fontWeight: 900, letterSpacing: '-0.02em' }}>
            Coś poszło nie tak
          </h1>
          <p style={{ margin: '10px 0 0', fontSize: '14px', lineHeight: 1.55, color: '#6f6760' }}>
            Wystąpił problem z wczytaniem aplikacji. Odśwież stronę albo spróbuj ponownie za chwilę.
          </p>
          {error.digest && (
            <p
              style={{
                display: 'inline-block',
                margin: '16px 0 0',
                padding: '4px 10px',
                borderRadius: '8px',
                background: '#f5f2ee',
                color: '#756e67',
                fontSize: '11px',
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              }}
            >
              Kod błędu: {error.digest}
            </p>
          )}
          <div style={{ marginTop: '24px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                height: '44px',
                borderRadius: '12px',
                border: 'none',
                background: '#d71f16',
                color: '#ffffff',
                fontSize: '14px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Spróbuj ponownie
            </button>
            <a
              href="/"
              style={{
                height: '44px',
                borderRadius: '12px',
                border: '1px solid #e5ded6',
                background: '#faf8f5',
                color: '#201d1a',
                fontSize: '14px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                textDecoration: 'none',
              }}
            >
              Wróć na stronę główną
            </a>
          </div>
        </div>
        <p style={{ marginTop: '20px', fontSize: '12px', color: '#8b827a' }}>Yummy Rybnik</p>
      </body>
    </html>
  )
}
