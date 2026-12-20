import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { z } from 'zod'
import { api } from '@/lib/api'
import { useI18n } from '@/i18n'
import { Button, Field, inputCls } from '@/components/ui'
import { BrandMark, Wordmark } from '@/components/Layout'

function readRecoveryToken(): string | null {
  if (typeof window === 'undefined') return null
  const rawHash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  const params = new URLSearchParams(rawHash)
  const type = params.get('type')
  const token = params.get('access_token')?.trim() ?? ''
  if (token && (!type || type === 'recovery')) return token
  const search = new URLSearchParams(window.location.search)
  const qToken = search.get('access_token')?.trim() ?? ''
  if (qToken && (!search.get('type') || search.get('type') === 'recovery')) return qToken
  return null
}

export default function ResetPassword() {
  const { t, lang, toggleLang } = useI18n()
  const [token] = useState<string | null>(() => readRecoveryToken())
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const schema = useMemo(
    () =>
      z
        .object({
          password: z.string().min(8, t('reset.passwordMin')),
          confirm: z.string(),
        })
        .refine((v) => v.password === v.confirm, {
          path: ['confirm'],
          message: t('reset.mismatch'),
        }),
    [t],
  )

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!token) return
    setFormError(null)
    const parsed = schema.safeParse({ password, confirm })
    if (!parsed.success) {
      const f = parsed.error.flatten().fieldErrors
      setErrors({ password: f.password?.[0], confirm: f.confirm?.[0] })
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await api.resetPassword(token, parsed.data.password)
      setDone(true)
      window.history.replaceState(null, '', '/reset-password')
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t('common.unknownError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-full bg-page px-4 pb-10 pt-4 sm:px-6">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <Wordmark />
        </div>
        <button
          onClick={toggleLang}
          aria-label={t('nav.language')}
          lang={lang === 'ar' ? 'en' : 'ar'}
          className="rounded-md px-2 py-1 text-[13px] font-medium text-sub transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
        >
          {t('nav.language')}
        </button>
      </header>

      <main className="mx-auto mt-[12vh] w-full max-w-[360px]">
        <h1 className="text-[22px] font-bold leading-7 tracking-[-0.02em]">{t('reset.title')}</h1>
        <p className="mt-1 text-[13px] text-sub">{t('reset.subtitle')}</p>

        {done ? (
          <div className="mt-5 space-y-4">
            <p role="status" className="rounded-control bg-ok-bg px-3 py-2 text-[13px] text-ok">
              {t('reset.success')}
            </p>
            <Link
              to="/login"
              className="inline-flex h-10 w-full items-center justify-center rounded-control bg-accent px-4 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
            >
              {t('reset.toLogin')}
            </Link>
          </div>
        ) : !token ? (
          <div className="mt-5 space-y-4">
            <p role="alert" className="rounded-control bg-bad-bg px-3 py-2 text-[13px] text-bad">
              {t('reset.missingToken')}
            </p>
            <Link
              to="/login"
              className="inline-flex h-10 w-full items-center justify-center rounded-control border border-line bg-surface px-4 text-[13px] font-medium text-ink hover:bg-surface-2"
            >
              {t('login.backToLogin')}
            </Link>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="mt-5 flex w-full flex-col">
            <div className="space-y-3">
              <Field label={t('reset.newPassword')} htmlFor="new-password" error={errors.password}>
                <input
                  id="new-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputCls} text-start`}
                />
              </Field>
              <Field label={t('reset.confirmPassword')} htmlFor="confirm-password" error={errors.confirm}>
                <input
                  id="confirm-password"
                  type="password"
                  dir="ltr"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={`${inputCls} text-start`}
                />
              </Field>
            </div>

            {formError && (
              <p role="alert" className="mt-3 rounded-control bg-bad-bg px-3 py-2 text-[13px] text-bad">
                {formError}
              </p>
            )}

            <Button type="submit" variant="primary" loading={busy} className="mt-4 w-full">
              {t('reset.submit')}
            </Button>
          </form>
        )}
      </main>
    </div>
  )
}
