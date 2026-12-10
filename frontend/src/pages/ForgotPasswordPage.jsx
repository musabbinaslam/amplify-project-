import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { MailCheck, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import AuthShell from '../components/auth/AuthShell';
import shakeClasses from '../components/ui/FormShake.module.css';
import classes from './LoginPage.module.css';

const RESEND_COOLDOWN_SECONDS = 60;

const ForgotPasswordPage = () => {
  const reduceMotion = useReducedMotion();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const resetPassword = useAuthStore((s) => s.resetPassword);

  const initialEmail =
    searchParams.get('email')?.trim()
    || String(location.state?.email || '').trim();

  const [email, setEmail] = useState(initialEmail);
  const [submitting, setSubmitting] = useState(false);
  const [sentToEmail, setSentToEmail] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [fieldError, setFieldError] = useState(false);
  const [shaking, setShaking] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const triggerShake = () => {
    setFieldError(true);
    setShaking(true);
    window.setTimeout(() => setShaking(false), 300);
  };

  const sendResetLink = async (targetEmail) => {
    const trimmed = String(targetEmail || '').trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      triggerShake();
      toast.error('Enter a valid email address');
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(trimmed);
      setSentToEmail(trimmed);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast.success('Reset instructions sent! Check your inbox.');
    } catch (err) {
      if (err?.code === 'auth/too-many-requests') {
        toast.error('Too many requests. Please wait a few minutes and try again.');
      } else {
        toast.error(err?.message || 'Could not send reset email. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await sendResetLink(email);
  };

  const handleResend = async () => {
    if (cooldown > 0 || submitting || !sentToEmail) return;
    await sendResetLink(sentToEmail);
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
      <span className={classes.eyebrow}>Account Recovery</span>
      <h1 className={classes.heading}>Forgot password?</h1>
      <p className={classes.subtitle}>
        Enter the email linked to your CallsFlow account and we&apos;ll send a secure link to choose a new password.
      </p>
    </>
  );

  return (
    <AuthShell brand={brandPanel}>
      <motion.div initial="hidden" animate="visible" variants={fieldMotion}>
        {sentToEmail ? (
          <div className={classes.statusCard}>
            <div className={classes.statusIconWrap} aria-hidden="true">
              <MailCheck size={22} />
            </div>
            <h2 className={classes.statusTitle}>Check your inbox</h2>
            <p className={classes.statusBody}>
              If an account exists for <strong>{sentToEmail}</strong>, we sent a password reset link from{' '}
              <strong>admin@callsflow.io</strong>. Check your spam or promotions folder if it doesn&apos;t arrive within a minute.
            </p>
            <button
              type="button"
              className={classes.secondaryBtn}
              onClick={handleResend}
              disabled={cooldown > 0 || submitting}
            >
              <RotateCcw size={15} />
              {submitting
                ? 'Sending...'
                : cooldown > 0
                  ? `Resend available in ${cooldown}s`
                  : 'Resend reset link'}
            </button>
            <button
              type="button"
              className={classes.forgotLink}
              style={{ alignSelf: 'center', marginTop: 4 }}
              onClick={() => {
                setSentToEmail('');
                setCooldown(0);
              }}
            >
              Use a different email address
            </button>
          </div>
        ) : (
          <form className={classes.form} onSubmit={handleSubmit}>
            <div className={classes.fieldGroup}>
              <label className={classes.label} htmlFor="forgot-email">Email address</label>
              <input
                id="forgot-email"
                className={`${classes.input} ${shakeClasses.shakeTarget} ${
                  fieldError ? shakeClasses.isError : ''
                } ${shaking ? shakeClasses.isShaking : ''}`}
                type="email"
                autoComplete="email"
                autoFocus
                placeholder="you@example.com"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldError) setFieldError(false);
                }}
              />
              <p className={classes.hintText}>
                Works for email/password accounts as well as Google accounts if you&apos;d like to add a password.
              </p>
            </div>

            <button className={classes.submitBtn} type="submit" disabled={submitting}>
              {submitting ? 'Sending reset link...' : 'Send Reset Link'}
            </button>
          </form>
        )}
      </motion.div>

      <p className={classes.footer}>
        Remembered your password?{' '}
        <Link
          to={email.trim() ? `/login?email=${encodeURIComponent(email.trim())}` : '/login'}
          className={classes.footerLink}
        >
          Back to Sign in
        </Link>
      </p>
    </AuthShell>
  );
};

export default ForgotPasswordPage;
