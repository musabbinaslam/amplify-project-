/* eslint-disable react/prop-types -- internal signup step; single call site */
import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import FieldError from './FieldError';
import { FIELD_IDS } from './signupConfig';
import s from '../../../pages/SignupPage.module.css';
import flow from './SignupFlow.module.css';

function GoogleIcon() {
  return (
    <svg className={s.googleIcon} viewBox="0 0 24 24" width="20" height="20" aria-hidden>
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

export default function AccountStep({ form, update, errors, onGoogle, submitting }) {
  const [showPassword, setShowPassword] = useState(false);
  const inputClass = (field) => `${s.input} ${errors[field] ? flow.invalid : ''}`;
  const described = (field) => (errors[field] ? `${FIELD_IDS[field]}-error` : undefined);

  return (
    <div className={flow.stepFields}>
      <button type="button" className={s.googleBtn} onClick={onGoogle} disabled={submitting}>
        <GoogleIcon />
        Continue with Google
      </button>

      <div className={s.divider}>
        <span className={s.dividerLine} />
        <span className={s.dividerText}>or with email</span>
        <span className={s.dividerLine} />
      </div>

      <div className={s.formGrid}>
        <div className={s.fieldGroup}>
          <div className={flow.labelRow}>
            <label className={s.label} htmlFor={FIELD_IDS.fullName}>Full name</label>
            <FieldError id={`${FIELD_IDS.fullName}-error`} message={errors.fullName} />
          </div>
          <input
            id={FIELD_IDS.fullName}
            className={inputClass('fullName')}
            type="text"
            autoComplete="name"
            placeholder="John Doe"
            value={form.fullName}
            onChange={(e) => update('fullName', e.target.value)}
            aria-invalid={Boolean(errors.fullName)}
            aria-describedby={described('fullName')}
          />
        </div>

        <div className={s.fieldGroup}>
          <div className={flow.labelRow}>
            <label className={s.label} htmlFor={FIELD_IDS.email}>Email</label>
            <FieldError id={`${FIELD_IDS.email}-error`} message={errors.email} />
          </div>
          <input
            id={FIELD_IDS.email}
            className={inputClass('email')}
            type="email"
            autoComplete="email"
            placeholder="john@example.com"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={described('email')}
          />
        </div>

        <div className={s.fieldGroup}>
          <div className={flow.labelRow}>
            <label className={s.label} htmlFor={FIELD_IDS.password}>Password</label>
            <FieldError id={`${FIELD_IDS.password}-error`} message={errors.password} />
          </div>
          <div className={flow.passwordWrap}>
            <input
              id={FIELD_IDS.password}
              className={inputClass('password')}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="6+ characters"
              value={form.password}
              onChange={(e) => update('password', e.target.value)}
              aria-invalid={Boolean(errors.password)}
              aria-describedby={described('password')}
            />
            <button
              type="button"
              className={flow.passwordToggle}
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <div className={s.fieldGroup}>
          <div className={flow.labelRow}>
            <label className={s.label} htmlFor={FIELD_IDS.confirmPassword}>Confirm password</label>
            <FieldError id={`${FIELD_IDS.confirmPassword}-error`} message={errors.confirmPassword} />
          </div>
          <input
            id={FIELD_IDS.confirmPassword}
            className={inputClass('confirmPassword')}
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Repeat password"
            value={form.confirmPassword}
            onChange={(e) => update('confirmPassword', e.target.value)}
            aria-invalid={Boolean(errors.confirmPassword)}
            aria-describedby={described('confirmPassword')}
          />
        </div>
      </div>
    </div>
  );
}
