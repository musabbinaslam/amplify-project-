/* eslint-disable react/prop-types -- internal signup step; single call site */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Building2, Check, Loader2, Lock } from 'lucide-react';
import { EASE_SMOOTH } from '../../../motion/appMotion';
import FieldError from './FieldError';
import { FIELD_IDS } from './signupConfig';
import s from '../../../pages/SignupPage.module.css';
import flow from './SignupFlow.module.css';

export default function InviteStep({ form, update, errors, locked, inviteName, inviteChecking, inviteError }) {
  const reduceMotion = useReducedMotion();
  const error = errors.inviteCode || inviteError;

  return (
    <div className={flow.stepFields}>
      <div className={s.fieldGroup}>
        <label className={s.label} htmlFor={FIELD_IDS.inviteCode}>
          Agency invite code
          <span className={s.required}>*</span>
        </label>
        <div className={flow.inviteInputWrap}>
          {locked ? <Lock className={flow.inviteLeading} size={15} aria-hidden /> : null}
          <input
            id={FIELD_IDS.inviteCode}
            className={`${s.input} ${flow.inviteInput} ${locked ? flow.inviteInputLocked : ''} ${error ? flow.invalid : ''}`}
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="AGENCY-XXXXXX"
            value={form.inviteCode}
            onChange={(e) => update('inviteCode', e.target.value.toUpperCase())}
            readOnly={locked}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${FIELD_IDS.inviteCode}-error` : undefined}
          />
          <span className={flow.inviteTrailing} aria-hidden>
            {inviteChecking ? <Loader2 className={flow.spin} size={16} /> : null}
            {!inviteChecking && inviteName ? <Check className={flow.inviteOk} size={16} strokeWidth={2.6} /> : null}
          </span>
        </div>
        <FieldError id={`${FIELD_IDS.inviteCode}-error`} message={error} />
        {locked ? <p className={flow.hint}>Filled in from your invite link.</p> : null}
      </div>

      <AnimatePresence initial={false}>
        {inviteName ? (
          <motion.div
            key={inviteName}
            className={flow.agencyPreview}
            initial={reduceMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: EASE_SMOOTH }}
          >
            <span className={flow.agencyPreviewIcon} aria-hidden>
              <Building2 size={18} />
            </span>
            <span className={flow.agencyPreviewText}>
              <span className={flow.agencyPreviewLabel}>You are joining</span>
              <span className={flow.agencyPreviewName}>{inviteName}</span>
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
