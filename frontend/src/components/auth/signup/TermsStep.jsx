/* eslint-disable react/prop-types -- internal signup step; single call site */
import { FileText } from 'lucide-react';
import FieldError from './FieldError';
import { FIELD_IDS } from './signupConfig';
import s from '../../../pages/SignupPage.module.css';
import flow from './SignupFlow.module.css';

export default function TermsStep({ summary, termsAccepted, onTermsChange, onOpenTerms, error }) {
  return (
    <div className={flow.stepFields}>
      {summary.length ? (
        <dl className={flow.summary}>
          {summary.map(([label, value]) => (
            <div key={label} className={flow.summaryRow}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className={s.tosInlineWrap}>
        <div className={s.tosCard}>
          <span className={s.tosCardIcon} aria-hidden>
            <FileText size={18} />
          </span>
          <div className={s.tosCardBody}>
            <p className={s.tosCardTitle}>Calls Flow LLC Terms</p>
            <p className={s.tosCardCopy}>
              Credits are non-refundable. Review the full terms before you create your account.
            </p>
            <button type="button" className={s.tosLink} onClick={onOpenTerms}>
              Read Terms of Service &amp; Privacy Policy
            </button>
          </div>
        </div>

        <div className={s.tosRow}>
          <input
            id={FIELD_IDS.terms}
            type="checkbox"
            className={s.tosCheckbox}
            checked={termsAccepted}
            onChange={(e) => onTermsChange(e.target.checked)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${FIELD_IDS.terms}-error` : undefined}
          />
          <p className={s.tosLabel}>
            <label htmlFor={FIELD_IDS.terms}>I agree to the </label>
            <button type="button" className={s.tosLink} onClick={onOpenTerms}>
              Terms of Service &amp; Privacy Policy
            </button>
          </p>
        </div>
        <FieldError id={`${FIELD_IDS.terms}-error`} message={error} />
      </div>
    </div>
  );
}
