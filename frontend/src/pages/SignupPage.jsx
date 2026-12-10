import { useEffect, useState, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, Navigate, Link, useSearchParams, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import useAuthStore from '../store/authStore';
import AuthShell from '../components/auth/AuthShell';
import {
  DEFAULT_PHONE_COUNTRY,
  buildInternationalPhone,
} from '../constants/countryDialCodes';
import classes from './SignupPage.module.css';
import flow from '../components/auth/signup/SignupFlow.module.css';
import { referralService } from '../services/referralService';
import {
  resolveAgencyInvite,
  claimAgencyInvite,
  registerAgencyApplication,
} from '../services/agencyService';
import { AGENCY_POST_AUTH_RETRY_KEY } from '../utils/agencyGate';
import { initMetaPixelOnSignupPage, trackSignupComplete } from '../services/metaPixel';
import PersonaVerificationBlocker from '../components/auth/PersonaVerificationBlocker';
import TrackChooser from '../components/auth/signup/TrackChooser';
import SignupProgress from '../components/auth/signup/SignupProgress';
import AccountStep from '../components/auth/signup/AccountStep';
import ProfileStep from '../components/auth/signup/ProfileStep';
import AgencyStep from '../components/auth/signup/AgencyStep';
import InviteStep from '../components/auth/signup/InviteStep';
import TermsStep from '../components/auth/signup/TermsStep';
import {
  CHOOSER_COPY,
  FIELD_IDS,
  FIREBASE_FIELD_ERRORS,
  STEP_COPY,
  TRACK_LABEL,
  stepsForTrack,
  trackFromPath,
  validateStep,
} from '../components/auth/signup/signupConfig';
import { EASE_SMOOTH } from '../motion/appMotion';

import { TOS_VERSION, TOS_TEXT } from '../utils/legalText';

function highlightTitle(title, highlight) {
  if (!highlight || !title.toLowerCase().includes(highlight.toLowerCase())) {
    return title;
  }
  const idx = title.toLowerCase().indexOf(highlight.toLowerCase());
  const before = title.slice(0, idx);
  const mid = title.slice(idx, idx + highlight.length);
  const after = title.slice(idx + highlight.length);
  return (
    <>
      {before}
      <span className={classes.titleHighlight}>{mid}</span>
      {after}
    </>
  );
}

const TosModal = ({ onAccept, onDecline }) =>
  createPortal(
    <div className={classes.tosModalOverlay} role="dialog" aria-modal="true" aria-labelledby="tos-modal-title">
      <div className={classes.tosModal}>
        <div className={classes.tosModalHeader}>
          <h2 id="tos-modal-title" className={classes.tosModalTitle}>Terms of Service — Calls Flow LLC</h2>
          <button className={classes.tosModalClose} onClick={onDecline} aria-label="Close">×</button>
        </div>
        <div className={classes.tosModalBody}>{TOS_TEXT}</div>
        <div className={classes.tosModalFooter}>
          <button className={classes.tosDeclineBtn} onClick={onDecline}>Decline</button>
          <button className={classes.tosAcceptBtn} onClick={onAccept}>I Agree &amp; Continue</button>
        </div>
      </div>
    </div>,
    document.body,
  );

const FIREBASE_ERROR_MAP = {
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
  'auth/weak-password': 'Password must be at least 6 characters',
  'auth/invalid-email': 'Invalid email address',
  'auth/operation-not-allowed': 'Email/password sign-up is not enabled',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'Network error — check your connection and try again.',
  'auth/popup-blocked': 'Sign-up popup was blocked by your browser. Allow popups and try again.',
};

const getFirebaseErrorMessage = (error) => {
  const code = error?.code;
  return FIREBASE_ERROR_MAP[code] || error?.message || 'Something went wrong';
};

const SignupPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const token = useAuthStore((s) => s.token);
  const authUser = useAuthStore((s) => s.user);
  const signup = useAuthStore((s) => s.signup);
  const googleLogin = useAuthStore((s) => s.googleLogin);
  const saveGoogleOnboarding = useAuthStore((s) => s.saveGoogleOnboarding);
  const refreshUserRole = useAuthStore((s) => s.refreshUserRole);
  const setUserField = useAuthStore((s) => s.setUserField);

  const [searchParams] = useSearchParams();
  const [refCode] = useState(() => searchParams.get('ref')?.trim().toUpperCase() || '');
  const agencyParam = useMemo(
    () => searchParams.get('agency')?.trim().toUpperCase() || '',
    [searchParams],
  );
  const track = trackFromPath(location.pathname);

  // Invite and referral links land on /signup; send them straight to their path once.
  const [entryRedirect] = useState(() => {
    if (agencyParam && track !== 'join') return `/signup/join${location.search}`;
    if (!track && refCode) return `/signup/agent${location.search}`;
    return '';
  });
  const entryRedirectDone = useRef(false);

  const [phase, setPhase] = useState('form');
  const [google, setGoogle] = useState(false);
  const googleFlowActive = useRef(false);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phoneCountry: DEFAULT_PHONE_COUNTRY,
    phone: '',
    weeklySpend: '',
    usedInbound: '',
    verticals: '',
    hearAbout: '',
    password: '',
    confirmPassword: '',
    inviteCode: agencyParam || '',
    agencyName: '',
    agencyWebsite: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [showTosModal, setShowTosModal] = useState(false);
  const [invitePreview, setInvitePreview] = useState(null);
  const [invitePreviewError, setInvitePreviewError] = useState('');
  const [inviteChecking, setInviteChecking] = useState(false);

  const [stepId, setStepId] = useState(null);
  const [direction, setDirection] = useState(1);
  const [errors, setErrors] = useState({});
  const pendingFocus = useRef('');

  const steps = useMemo(() => (track ? stepsForTrack(track, { google }) : []), [track, google]);
  const currentStep = steps.includes(stepId) ? stepId : steps[0];
  const stepIndex = steps.indexOf(currentStep);
  const isLastStep = stepIndex === steps.length - 1;

  useEffect(() => {
    initMetaPixelOnSignupPage();
  }, []);

  useEffect(() => {
    if (entryRedirect && !entryRedirectDone.current) {
      entryRedirectDone.current = true;
      navigate(entryRedirect, { replace: true });
    }
  }, [entryRedirect, navigate]);

  useEffect(() => {
    if (agencyParam) {
      setForm((prev) => ({ ...prev, inviteCode: agencyParam }));
    }
  }, [agencyParam]);

  useEffect(() => {
    setStepId(null);
    setErrors({});
    setDirection(1);
  }, [track]);

  useEffect(() => {
    if (track !== 'join') {
      setInvitePreview(null);
      setInvitePreviewError('');
      setInviteChecking(false);
      return undefined;
    }
    const code = String(form.inviteCode || '').trim().toUpperCase();
    if (code.length < 8) {
      setInvitePreview(null);
      setInvitePreviewError('');
      setInviteChecking(false);
      return undefined;
    }
    let cancelled = false;
    setInviteChecking(true);
    const timer = window.setTimeout(async () => {
      try {
        const out = await resolveAgencyInvite(code);
        if (cancelled) return;
        setInvitePreview(out);
        setInvitePreviewError('');
      } catch (err) {
        if (cancelled) return;
        setInvitePreview(null);
        setInvitePreviewError(err?.message || 'Invalid invite code');
      } finally {
        if (!cancelled) setInviteChecking(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [track, form.inviteCode]);

  // Resume incomplete Google/profile onboarding. Stay on the chooser when
  // there is no track yet so "Change account type" can pick agency/join/agent.
  useEffect(() => {
    if (!token || authUser?.onboardingCompleted !== false || submitting) return undefined;
    googleFlowActive.current = true;
    setGoogle(true);
    setForm((prev) => ({
      ...prev,
      fullName: prev.fullName || authUser?.name || '',
      email: prev.email || authUser?.email || '',
    }));
    if (!track) return undefined;
    const resumeSteps = stepsForTrack(track, { google: true });
    if (resumeSteps[0]) setStepId(resumeSteps[0]);
    return undefined;
  }, [
    token,
    authUser?.onboardingCompleted,
    authUser?.name,
    authUser?.email,
    submitting,
    track,
  ]);

  if (
    token
    && phase === 'form'
    && !googleFlowActive.current
    && !submitting
    && authUser?.onboardingCompleted !== false
  ) {
    return <Navigate to="/app" replace />;
  }

  if (entryRedirect && !entryRedirectDone.current) {
    return null;
  }

  const clearError = (field) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const update = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    clearError(field);
  };

  const inviteCodeTyped = String(form.inviteCode || '').trim();
  const validationContext = {
    inviteName: invitePreview?.name || '',
    inviteChecking,
    inviteError: inviteCodeTyped && inviteCodeTyped.length < 8
      ? 'Enter the full invite code (AGENCY-XXXXXX)'
      : invitePreviewError,
    termsAccepted,
  };

  const focusField = (field) => {
    const id = FIELD_IDS[field];
    if (!id) return;
    window.requestAnimationFrame(() => document.getElementById(id)?.focus());
  };

  const goToStep = (target, dir, nextErrors = {}) => {
    setDirection(dir);
    setErrors(nextErrors);
    const firstField = Object.keys(nextErrors)[0];
    if (target === currentStep) {
      if (firstField) focusField(firstField);
      return;
    }
    pendingFocus.current = firstField || '';
    setStepId(target);
  };

  const searchWithout = (key) => {
    const params = new URLSearchParams(location.search);
    params.delete(key);
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  const selectTrack = (id) => {
    navigate(`/signup/${id}${id === 'join' ? location.search : searchWithout('agency')}`);
  };

  const toChooser = () => {
    navigate(`/signup${searchWithout('agency')}`);
  };

  const buildPhone = () => buildInternationalPhone(form.phoneCountry, form.phone);

  const finishPostAuth = async () => {
    if (refCode && (track === 'agent' || track === 'join')) {
      try {
        await referralService.claimCode(refCode);
        toast.success('Referral code applied!');
      } catch (refErr) {
        console.warn('[Referral] Claim failed:', refErr.message);
      }
    }
    if (track === 'join') {
      const code = String(form.inviteCode || '').trim().toUpperCase();
      const joined = await claimAgencyInvite(code);
      await refreshUserRole();
      // Re-apply after refresh so a stale /me cache cannot wipe membership.
      if (joined?.agencyId) {
        const membershipRole = joined.role || joined.membershipRole || 'agency_agent';
        setUserField('agencyId', joined.agencyId);
        setUserField('agencyRole', membershipRole);
        setUserField('role', membershipRole);
        setUserField('agencyStatus', 'active');
        if (joined.agencyName) setUserField('agencyName', joined.agencyName);
      }
      toast.success(invitePreview?.name
        ? `Joined ${invitePreview.name}`
        : 'Joined agency');
    }
    if (track === 'agency') {
      const { agency } = await registerAgencyApplication({
        name: String(form.agencyName || '').trim(),
        website: String(form.agencyWebsite || '').trim() || undefined,
      });
      await refreshUserRole();
      // Re-apply after refresh so a stale /me cache cannot wipe gate fields.
      if (agency?.id) {
        setUserField('agencyId', agency.id);
        setUserField('agencyRole', 'agency_admin');
        setUserField('role', 'agency_admin');
        setUserField('agencyStatus', agency.status || 'pending');
        if (agency.name) setUserField('agencyName', agency.name);
      }
      toast.success('Agency application submitted — awaiting approval');
    }
  };

  const runPostAuth = async () => {
    try {
      await finishPostAuth();
      try { sessionStorage.removeItem(AGENCY_POST_AUTH_RETRY_KEY); } catch { /* ignore */ }
    } catch (postErr) {
      try {
        sessionStorage.setItem(AGENCY_POST_AUTH_RETRY_KEY, JSON.stringify({
          track,
          inviteCode: String(form.inviteCode || '').trim().toUpperCase(),
          agencyName: String(form.agencyName || '').trim(),
          agencyWebsite: String(form.agencyWebsite || '').trim(),
          at: Date.now(),
        }));
      } catch { /* ignore */ }
      toast.error(postErr?.message || 'Account created, but agency step failed — you can retry from Profile');
    }
  };

  const submitEmailSignup = async () => {
    setSubmitting(true);
    try {
      await signup({
        ...form,
        phone: buildPhone(),
        tosAccepted: true,
        tosVersion: TOS_VERSION,
        tosAcceptedAt: new Date().toISOString(),
      });
      await trackSignupComplete({
        email: form.email,
        phone: buildPhone(),
        fullName: form.fullName,
      });
      await runPostAuth();
      toast.success('Account created!');
      setPhase('verification');
    } catch (err) {
      const fieldError = FIREBASE_FIELD_ERRORS[err?.code];
      if (fieldError) {
        const [field, message] = fieldError;
        goToStep('account', -1, { [field]: message });
      }
      toast.error(getFirebaseErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const submitGoogleOnboarding = async () => {
    setSubmitting(true);
    try {
      await saveGoogleOnboarding({
        ...form,
        phone: buildPhone(),
        tosAccepted: true,
        tosVersion: TOS_VERSION,
        tosAcceptedAt: new Date().toISOString(),
      });
      const signedInUser = useAuthStore.getState().user;
      await trackSignupComplete({
        email: signedInUser?.email || '',
        phone: buildPhone(),
        fullName: form.fullName || signedInUser?.name || '',
      });
      await runPostAuth();
      toast.success('Account created!');
      googleFlowActive.current = false;
      setPhase('verification');
    } catch (err) {
      toast.error(err?.message || 'Failed to save profile');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignup = async () => {
    if (submitting) return;
    setSubmitting(true);
    googleFlowActive.current = true;
    try {
      const { needsOnboarding, user } = await googleLogin();
      if (needsOnboarding) {
        const withoutAccount = stepsForTrack(track);
        const nextStep = withoutAccount[withoutAccount.indexOf('account') + 1] || 'profile';
        setForm((prev) => ({
          ...prev,
          fullName: prev.fullName || user?.displayName || '',
          email: prev.email || user?.email || '',
        }));
        setGoogle(true);
        goToStep(nextStep, 1);
      } else {
        toast.success('Welcome back!');
        googleFlowActive.current = false;
        navigate('/app');
      }
    } catch (err) {
      googleFlowActive.current = false;
      const ignorable = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request'];
      if (!ignorable.includes(err?.code)) {
        toast.error(getFirebaseErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = (e) => {
    e.preventDefault();
    if (submitting) return;

    const stepErrors = validateStep(currentStep, form, validationContext);
    if (Object.keys(stepErrors).length) {
      goToStep(currentStep, 1, stepErrors);
      if (stepErrors.terms) setShowTosModal(true);
      return;
    }
    if (!isLastStep) {
      goToStep(steps[stepIndex + 1], 1);
      return;
    }

    for (const step of steps) {
      const errs = validateStep(step, form, validationContext);
      if (Object.keys(errs).length) {
        goToStep(step, -1, errs);
        return;
      }
    }
    if (google) submitGoogleOnboarding();
    else submitEmailSignup();
  };

  const handleBack = () => {
    if (submitting) return;
    if (stepIndex <= 0) {
      toChooser();
      return;
    }
    goToStep(steps[stepIndex - 1], -1);
  };

  // Cross-fades between chooser and a track. AnimatePresence initial={false} keeps first paint visible.
  const viewFade = reduceMotion
    ? { initial: false, animate: { opacity: 1 }, exit: { opacity: 1, transition: { duration: 0 } } }
    : {
      initial: { opacity: 0 },
      animate: { opacity: 1, transition: { duration: 0.2, ease: EASE_SMOOTH } },
      exit: { opacity: 0, transition: { duration: 0.12, ease: EASE_SMOOTH } },
    };

  const stepSlide = {
    enter: (dir) => (reduceMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: dir * 8 }),
    center: {
      opacity: 1,
      x: 0,
      transition: { duration: reduceMotion ? 0 : 0.22, ease: EASE_SMOOTH },
    },
    exit: (dir) => (reduceMotion
      ? { opacity: 1, x: 0, transition: { duration: 0 } }
      : { opacity: 0, x: dir * -8, transition: { duration: 0.15, ease: EASE_SMOOTH } }),
  };

  const renderEyebrow = (label) => (
    <div className={classes.brandLine}>
      <span className={classes.eyebrow}>{label}</span>
    </div>
  );

  const renderHeading = (heading, subtitle, highlight) => (
    <div className={classes.brandText}>
      <h1 className={`${classes.heading} ${flow.stepHeading}`}>{highlightTitle(heading, highlight)}</h1>
      <p className={`${classes.subtitle} ${flow.stepSubtitle}`}>{subtitle}</p>
    </div>
  );

  const bannerMotion = {
    initial: reduceMotion ? false : { opacity: 0, y: -6 },
    animate: { opacity: 1, y: 0 },
    exit: reduceMotion ? undefined : { opacity: 0, y: -4 },
    transition: { duration: 0.25, ease: EASE_SMOOTH },
  };

  const showReferralBanner = Boolean(refCode)
    && (!track || ((track === 'agent' || track === 'join') && stepIndex === 0));
  const showInviteBanner = track === 'join' && Boolean(invitePreview?.name) && currentStep !== 'invite';

  const banners = (
    <AnimatePresence mode="popLayout" initial={false}>
      {showReferralBanner ? (
        <motion.div key={`ref-${refCode}`} className={classes.referralBanner} {...bannerMotion}>
          <span className={classes.referralIcon} aria-hidden>✦</span>
          <span>
            Referral code{' '}
            <strong className={classes.referralCode}>{refCode}</strong>
            {' '}applied — welcome aboard!
          </span>
        </motion.div>
      ) : null}
      {showInviteBanner ? (
        <motion.div key={`invite-${invitePreview.name}`} className={classes.referralBanner} {...bannerMotion}>
          <span className={classes.referralIcon} aria-hidden>✦</span>
          <span>
            Joining agency{' '}
            <strong className={classes.referralCode}>{invitePreview.name}</strong>
          </span>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (phase === 'verification') {
    return (
      <AuthShell fitKey="verification">
        {renderEyebrow('Verification')}
        {renderHeading('Secure your account', 'Complete a quick identity check to finalize your setup.')}
        <PersonaVerificationBlocker
          onComplete={async () => {
            try {
              await refreshUserRole();
            } catch { /* best-effort; navigate anyway */ }
            navigate('/app');
          }}
        />
      </AuthShell>
    );
  }

  const stepCopy = track ? STEP_COPY[currentStep] : null;

  const summary = [
    [
      'Account type',
      track === 'agency'
        ? 'Agency admin (reviewed before approval)'
        : track === 'join'
          ? `Agent at ${invitePreview?.name || 'your agency'}`
          : 'Agent',
    ],
    ['Name', form.fullName || authUser?.name || ''],
    ['Email', google ? authUser?.email || '' : form.email],
    ...(track === 'agency' ? [['Agency', String(form.agencyName || '').trim()]] : []),
    ['Phone', form.phone ? buildPhone() : ''],
  ].filter(([, value]) => value);

  const renderStep = () => {
    if (currentStep === 'agency') {
      return <AgencyStep form={form} update={update} errors={errors} />;
    }
    if (currentStep === 'invite') {
      return (
        <InviteStep
          form={form}
          update={update}
          errors={errors}
          locked={Boolean(agencyParam)}
          inviteName={invitePreview?.name || ''}
          inviteChecking={inviteChecking}
          inviteError={validationContext.inviteError}
        />
      );
    }
    if (currentStep === 'account') {
      return (
        <AccountStep
          form={form}
          update={update}
          errors={errors}
          onGoogle={handleGoogleSignup}
          submitting={submitting}
        />
      );
    }
    if (currentStep === 'profile') {
      return <ProfileStep form={form} update={update} errors={errors} />;
    }
    return (
      <TermsStep
        summary={summary}
        termsAccepted={termsAccepted}
        onTermsChange={(checked) => {
          setTermsAccepted(checked);
          if (checked) clearError('terms');
        }}
        onOpenTerms={() => setShowTosModal(true)}
        error={errors.terms}
      />
    );
  };

  const submitLabel = google
    ? (submitting ? 'Saving...' : 'Complete setup')
    : (submitting ? 'Creating account...' : 'Create account');

  const chooserView = (
    <>
      {renderEyebrow(CHOOSER_COPY.eyebrow)}
      {renderHeading(CHOOSER_COPY.title, CHOOSER_COPY.subtitle, CHOOSER_COPY.highlight)}
      {banners}
      <TrackChooser onSelect={selectTrack} />
    </>
  );

  const trackView = track ? (
    <>
      <div className={flow.stepTop}>
        <SignupProgress
          steps={steps}
          current={currentStep}
          trackLabel={TRACK_LABEL[track]}
          action={(
            <button type="button" className={flow.changeTrack} onClick={toChooser} disabled={submitting}>
              <ArrowLeft size={14} aria-hidden />
              Change account type
            </button>
          )}
        />
      </div>

      <form className={flow.stepForm} onSubmit={handleNext} noValidate>
        <div className={flow.stepViewport}>
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div
              key={`${track}-${currentStep}`}
              custom={direction}
              variants={stepSlide}
              initial="enter"
              animate="center"
              exit="exit"
              onAnimationComplete={(definition) => {
                if (definition !== 'center' || !pendingFocus.current) return;
                focusField(pendingFocus.current);
                pendingFocus.current = '';
              }}
            >
              {renderHeading(stepCopy.title, stepCopy.subtitle, stepCopy.highlight)}
              {banners}
              {renderStep()}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className={flow.stepActions}>
          <button type="button" className={flow.backBtn} onClick={handleBack} disabled={submitting}>
            <ArrowLeft size={16} aria-hidden />
            Back
          </button>
          <button className={`${classes.submitBtn} ${flow.nextBtn}`} type="submit" disabled={submitting}>
            {isLastStep ? submitLabel : 'Next'}
            {isLastStep ? null : <ArrowRight size={16} aria-hidden />}
          </button>
        </div>
      </form>

      {stepIndex === 0 ? (
        <p className={flow.footer}>
          Already have an account?{' '}
          <Link to="/login" className={flow.footerLink}>Sign in</Link>
        </p>
      ) : null}
    </>
  ) : null;

  return (
    <AuthShell
      fitKey={[
        track || 'chooser',
        currentStep || 'home',
        showReferralBanner ? 'ref' : '',
        showInviteBanner ? 'inv' : '',
      ].join(':')}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={track || 'chooser'} className={classes.brandCopy} {...viewFade}>
          {track ? trackView : chooserView}
        </motion.div>
      </AnimatePresence>

      {showTosModal ? (
        <TosModal
          onAccept={() => {
            setTermsAccepted(true);
            clearError('terms');
            setShowTosModal(false);
          }}
          onDecline={() => setShowTosModal(false)}
        />
      ) : null}
    </AuthShell>
  );
};

export default SignupPage;
