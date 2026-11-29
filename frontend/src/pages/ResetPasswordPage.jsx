import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, Loader2, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import AuthShell from '../components/auth/AuthShell';
import shakeClasses from '../components/ui/FormShake.module.css';
import classes from './LoginPage.module.css';

const RESET_ERROR_MAP = {
  'auth/expired-action-code': 'This password reset link has expired. Please request a fresh one.',
  'auth/invalid-action-code': 'This password reset link is invalid or has already been used.',
  'auth/user-disabled': 'This account has been disabled. Contact support for assistance.',
  'auth/user-not-found': 'No account was found for this reset link.',
  'auth/weak-password': 'Password must be at least 6 characters long.',
  'auth/network-request-failed': 'Network error while verifying reset link. Check your connection and retry.',
};

const getResetErrorMessage = (err) => {
  const code = err?.code;
  return RESET_ERROR_MAP[code] || err?.message || 'Unable to reset password with this link.';
};

const ResetPasswordPage = () => {
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const verifyResetCode = useAuthStore((s) => s.verifyResetCode);
  const confirmReset = useAuthStore((s) => s.confirmReset);

  const oobCode = String(searchParams.get('oobCode') || '').trim();

  const [status, setStatus] = useState(() => (oobCode ? 'verifying' : 'invalid'));
  const [accountEmail, setAccountEmail] = useState('');
  const [verifyError, setVerifyError] = useState(() => (
    oobCode ? '' : 'Missing password reset code. Please open the full link from your email or request a new one.'
  ));

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState(null);
  const [shakingField, setShakingField] = useState(null);

  useEffect(() => {
    if (!oobCode) {
      setStatus('invalid');
      setVerifyError('Missing password reset code. Please open the full link from your email or request a new one.');
      return undefined;
    }

    let cancelled = false;
    setStatus('verifying');

    verifyResetCode(oobCode)
      .then((email) => {
        if (cancelled) return;
        setAccountEmail(String(email || '').trim());
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setVerifyError(getResetErrorMessage(err));
        setStatus('invalid');
      });

    return () => {
      cancelled = true;
    };
  }, [oobCode, verifyResetCode]);

  const triggerShake = (field) => {
    setFieldError(field);
    setShakingField(field);
    window.setTimeout(() => setShakingField(null), 300);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 6) {
      triggerShake('password');
      toast.error('Password must be at least 6 characters');
      return;
    }
    if (password !== confirmPassword) {
      triggerShake('confirm');
      toast.error('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      await confirmReset(oobCode, password);
      setStatus('done');
      toast.success('Password updated! You can now sign in.');
    } catch (err) {
      if (err?.code === 'auth/expired-action-code' || err?.code === 'auth/invalid-action-code') {
        setVerifyError(getResetErrorMessage(err));
        setStatus('invalid');
      } else {
        triggerShake('all');
        toast.error(getResetErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fieldMotion = reduceMotion
    ? { hidden: { opacity: 1, y: 0 }, visible: { opacity: 1, y: 0 } }
    : {
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] },
        },
      };

  const brandPanel = (
    <>
      <span className={classes.eyebrow}>Account Security</span>
      <h1 className={classes.heading}>Set new password</h1>
      <p className={classes.subtitle}>
        Choose a strong new password for your CallsFlow account.
      </p>
    </>
  );

  const loginHref = accountEmail
    ? `/login?email=${encodeURIComponent(accountEmail)}`
    : '/login';
  const forgotHref = accountEmail
    ? `/forgot-password?email=${encodeURIComponent(accountEmail)}`
    : '/forgot-password';

  return (
    <AuthShell brand={brandPanel}>
      <motion.div initial="hidden" animate="visible" variants={fieldMotion}>
        {status === 'verifying' && (
          <div className={classes.statusCard}>
            <div className={classes.statusIconWrap} aria-hidden="true">
              <Loader2 size={22} style={{ animation: 'spin 1s linear infinite' }} />
            </div>
            <h2 className={classes.statusTitle}>Verifying reset link...</h2>
            <p className={classes.statusBody}>
              Hang tight while we confirm your secure password reset code.
            </p>
          </div>
        )}

        {status === 'invalid' && (
          <div className={classes.statusCard}>
            <div className={`${classes.statusIconWrap} ${classes.statusIconError}`} aria-hidden="true">
              <AlertTriangle size={22} />
            </div>
            <h2 className={classes.statusTitle}>Reset link unavailable</h2>
            <p className={classes.statusBody}>{verifyError}</p>
            <Link to={forgotHref} className={classes.submitBtn} style={{ textAlign: 'center', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              Request a New Reset Link
            </Link>
          </div>
        )}

        {status === 'done' && (
          <div className={classes.statusCard}>
            <div className={classes.statusIconWrap} aria-hidden="true">
              <CheckCircle2 size={22} />
            </div>
            <h2 className={classes.statusTitle}>Password updated</h2>
            <p className={classes.statusBody}>
              Your password for <strong>{accountEmail || 'your account'}</strong> has been reset. Use your new password to sign in.
            </p>
            <button
              type="button"
              className={classes.submitBtn}
              onClick={() => navigate(loginHref, { replace: true })}
            >
              Continue to Sign In
            </button>
          </div>
        )}

        {status === 'ready' && (
          <form className={classes.form} onSubmit={handleSubmit}>
            {accountEmail ? (
              <div className={classes.emailBadge} title={accountEmail}>
                <Mail size={14} />
                <span>{accountEmail}</span>
              </div>
            ) : null}

            <div className={classes.fieldGroup}>
              <label className={classes.label} htmlFor="reset-new-password">New password</label>
              <div className={classes.passwordWrap}>
                <input
                  id="reset-new-password"
                  className={`${classes.input} ${classes.passwordInput} ${shakeClasses.shakeTarget} ${
                    (fieldError === 'password' || fieldError === 'all') ? shakeClasses.isError : ''
                  } ${
                    (shakingField === 'password' || shakingField === 'all') ? shakeClasses.isShaking : ''
                  }`}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  autoFocus
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                />
                <button
                  type="button"
                  className={classes.eyeBtn}
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className={classes.fieldGroup}>
              <label className={classes.label} htmlFor="reset-confirm-password">Confirm new password</label>
              <div className={classes.passwordWrap}>
                <input
                  id="reset-confirm-password"
                  className={`${classes.input} ${classes.passwordInput} ${shakeClasses.shakeTarget} ${
                    (fieldError === 'confirm' || fieldError === 'all') ? shakeClasses.isError : ''
                  } ${
                    (shakingField === 'confirm' || shakingField === 'all') ? shakeClasses.isShaking : ''
                  }`}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                />
                <button
                  type="button"
                  className={classes.eyeBtn}
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide password confirmation' : 'Show password confirmation'}
                >
                  {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button className={classes.submitBtn} type="submit" disabled={submitting}>
              {submitting ? 'Updating password...' : 'Save New Password'}
            </button>
          </form>
        )}
      </motion.div>

      <p className={classes.footer}>
        <Link to={loginHref} className={classes.footerLink}>Back to Sign in</Link>
      </p>
    </AuthShell>
  );
};

export default ResetPasswordPage;
