import { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Eye, EyeOff } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import AuthShell from '../components/auth/AuthShell';
import shakeClasses from '../components/ui/FormShake.module.css';
import classes from './LoginPage.module.css';

const FIREBASE_ERROR_MAP = {
  'auth/user-not-found': 'No account found with this email',
  'auth/wrong-password': 'Incorrect password',
  'auth/invalid-credential': 'Invalid email or password',
  'auth/too-many-requests': 'Too many attempts. Please try again later',
  'auth/user-disabled': 'This account has been disabled',
  'auth/invalid-email': 'Invalid email address',
  'auth/network-request-failed': 'Network error — check your connection and try again',
  'auth/operation-not-allowed': 'This sign-in method is currently disabled',
  'auth/popup-blocked': 'Sign-in popup was blocked by your browser. Allow popups and try again.',
  'auth/no-account-yet':
    'No account found for this Google account. Please use Sign up with Google first.',
};

const IGNORABLE_POPUP_CODES = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
]);

const getFirebaseErrorMessage = (error) => {
  const code = error?.code;
  return FIREBASE_ERROR_MAP[code] || error?.message || 'Something went wrong';
};

const LoginPage = () => {
  const reduceMotion = useReducedMotion();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const googleSignIn = useAuthStore((s) => s.googleSignIn);

  const [email, setEmail] = useState(() => searchParams.get('email')?.trim() || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState(null);
  const [shakingField, setShakingField] = useState(null);

  const triggerShake = (field) => {
    setFieldError(field);
    setShakingField(field);
    setTimeout(() => setShakingField(null), 300);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedEmail = email.trim();

    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      triggerShake('email');
      return toast.error('Enter a valid email address');
    }
    if (!password) {
      triggerShake('password');
      return toast.error('Password is required');
    }

    setSubmitting(true);
    try {
      await login(trimmedEmail, password);
      const latestUser = useAuthStore.getState().user;
      if (latestUser?.onboardingCompleted === false) {
        toast('Please finish completing your profile setup.');
        navigate('/signup');
        return;
      }
      toast.success('Welcome back!');
      navigate('/app');
    } catch (err) {
      triggerShake('all');
      toast.error(getFirebaseErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (googleSubmitting || submitting) return;
    setGoogleSubmitting(true);
    try {
      const result = await googleSignIn();
      if (result?.needsOnboarding) {
        toast('Finish setting up your profile to continue.');
        navigate('/signup');
        return;
      }
      toast.success('Welcome back!');
      navigate('/app');
    } catch (err) {
      if (!IGNORABLE_POPUP_CODES.has(err?.code)) {
        toast.error(getFirebaseErrorMessage(err));
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const formStagger = reduceMotion
    ? { visible: { transition: { staggerChildren: 0 } } }
    : { visible: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } } };

  const fieldMotion = reduceMotion
    ? { hidden: { opacity: 1, y: 0 }, visible: { opacity: 1, y: 0 } }
    : {
        hidden: { opacity: 0, y: 10 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] },
        },
      };

  const forgotHref = email.trim()
    ? `/forgot-password?email=${encodeURIComponent(email.trim())}`
    : '/forgot-password';

  const brandPanel = (
    <>
      <span className={classes.eyebrow}>Agent Portal</span>
      <h1 className={classes.heading}>Welcome back</h1>
      <p className={classes.subtitle}>Sign in to access your dashboard and go live.</p>
    </>
  );

  return (
    <AuthShell brand={brandPanel}>
      <motion.div initial="hidden" animate="visible" variants={formStagger}>
        <motion.div variants={fieldMotion}>
          <button
            type="button"
            className={classes.googleBtn}
            onClick={handleGoogleLogin}
            disabled={googleSubmitting || submitting}
          >
            <svg className={classes.googleIcon} viewBox="0 0 24 24" width="20" height="20" aria-hidden>
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            {googleSubmitting ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </motion.div>

        <motion.div className={classes.divider} variants={fieldMotion}>
          <span className={classes.dividerLine} />
          <span className={classes.dividerText}>or</span>
          <span className={classes.dividerLine} />
        </motion.div>

        <motion.form className={classes.form} onSubmit={handleSubmit} variants={fieldMotion}>
          <div className={classes.fieldGroup}>
            <label className={classes.label} htmlFor="login-email">Email</label>
            <input
              id="login-email"
              className={`${classes.input} ${shakeClasses.shakeTarget} ${
                (fieldError === 'email' || fieldError === 'all') ? shakeClasses.isError : ''
              } ${
                (shakingField === 'email' || shakingField === 'all') ? shakeClasses.isShaking : ''
              }`}
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldError === 'email' || fieldError === 'all') setFieldError(null);
              }}
            />
          </div>

          <div className={classes.fieldGroup}>
            <div className={classes.labelRow}>
              <label className={classes.label} htmlFor="login-password">Password</label>
              <Link to={forgotHref} className={classes.forgotLink}>
                Forgot password?
              </Link>
            </div>
            <div className={classes.passwordWrap}>
              <input
                id="login-password"
                className={`${classes.input} ${classes.passwordInput} ${shakeClasses.shakeTarget} ${
                  (fieldError === 'password' || fieldError === 'all') ? shakeClasses.isError : ''
                } ${
                  (shakingField === 'password' || shakingField === 'all') ? shakeClasses.isShaking : ''
                }`}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldError === 'password' || fieldError === 'all') setFieldError(null);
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

          <button className={classes.submitBtn} type="submit" disabled={submitting || googleSubmitting}>
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </motion.form>
      </motion.div>

      <p className={classes.footer}>
        Don&apos;t have an account?{' '}
        <Link to="/signup" className={classes.footerLink}>Sign up</Link>
      </p>
    </AuthShell>
  );
};

export default LoginPage;
