import { useMemo, useState, type FormEvent } from 'react'
import { z } from 'zod'
import { toast } from 'sonner'
import { useAuth } from '@/lib/auth'
import { api } from '@/lib/api'
import { useI18n } from '@/i18n'
import { Button, Field, inputCls } from '@/components/ui'
import { BrandMark, Wordmark } from '@/components/Layout'

export default function Login() {
  const { login } = useAuth()
  const { t, lang, toggleLang } = useI18n()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState<'login' | 'forgot'>('login')
  const [resetSent, setResetSent] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const schema = useMemo(
    () =>
      z.object({
        email: z.string().trim().email(t('login.emailInvalid')),
        password: z.string().min(1, t('login.passwordRequired')),
      }),
    [t],
  )
  const emailSchema = useMemo(() => z.string().trim().email(t('login.emailInvalid')), [t])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setFormError(null)
    if (mode === 'forgot') {
      const parsedEmail = emailSchema.safeParse(email)
      if (!parsedEmail.success) {
        setErrors({ email: parsedEmail.error.issues[0]?.message })
        return
      }
      setErrors({})
      setBusy(true)
      try {
        await api.forgotPassword(parsedEmail.data)
        setResetSent(true)
      } catch (err) {
        setFormError(err instanceof Error ? err.message : t('common.unknownError'))
      } finally {
        setBusy(false)
      }
      return
    }
    const parsed = schema.safeParse({ email, password })
    if (!parsed.success) {
      const f = parsed.error.flatten().fieldErrors
      setErrors({ email: f.email?.[0], password: f.password?.[0] })
      return
    }
    setErrors({})
    setBusy(true)
    try {
      await login(parsed.data.email, parsed.data.password)
      toast.success(t('login.signedIn'))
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
        <form onSubmit={onSubmit} noValidate className="flex w-full flex-col">
          <h1 className="text-[22px] font-bold leading-7 tracking-[-0.02em]">{t('login.title')}</h1>
          <p className="mt-1 text-[13px] text-sub">{t('login.subtitle')}</p>

          <div className="mt-5 space-y-3">
            <Field label={t('login.email')} htmlFor="email" error={errors.email}>
              <input id="email" type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputCls} text-start`} />
            </Field>
            {mode === 'login' && (
              <Field label={t('login.password')} htmlFor="password" error={errors.password}>
                <input id="password" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} text-start`} />
              </Field>
            )}
          </div>

          {resetSent && mode === 'forgot' && (
            <p role="status" className="mt-3 rounded-control bg-ok-bg px-3 py-2 text-[13px] text-ok">
              {t('login.forgotSent')}
            </p>
          )}

          {formError && (
            <p role="alert" className="mt-3 rounded-control bg-bad-bg px-3 py-2 text-[13px] text-bad">
              {formError}
            </p>
          )}

          <Button type="submit" variant="primary" loading={busy} className="mt-4 w-full">
            {mode === 'login' ? t('login.submit') : t('login.sendReset')}
          </Button>
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'forgot' : 'login')
              setFormError(null)
              setErrors({})
              setResetSent(false)
            }}
            className="mt-3 self-start text-[12.5px] font-medium text-sub transition-colors hover:text-ink"
          >
            {mode === 'login' ? t('login.forgot') : t('login.backToLogin')}
          </button>
        </form>
      </main>
    </div>
  )
}
