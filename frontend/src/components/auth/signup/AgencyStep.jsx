/* eslint-disable react/prop-types -- internal signup step; single call site */
import { Info } from 'lucide-react';
import FieldError from './FieldError';
import { FIELD_IDS } from './signupConfig';
import s from '../../../pages/SignupPage.module.css';
import flow from './SignupFlow.module.css';

export default function AgencyStep({ form, update, errors }) {
  return (
    <div className={flow.stepFields}>
      <div className={s.fieldGroup}>
        <label className={s.label} htmlFor={FIELD_IDS.agencyName}>
          Agency name
          <span className={s.required}>*</span>
        </label>
        <input
          id={FIELD_IDS.agencyName}
          className={`${s.input} ${errors.agencyName ? flow.invalid : ''}`}
          type="text"
          autoComplete="organization"
          placeholder="Acme Insurance Group"
          value={form.agencyName}
          onChange={(e) => update('agencyName', e.target.value)}
          aria-invalid={Boolean(errors.agencyName)}
          aria-describedby={errors.agencyName ? `${FIELD_IDS.agencyName}-error` : undefined}
        />
        <FieldError id={`${FIELD_IDS.agencyName}-error`} message={errors.agencyName} />
      </div>

      <div className={s.fieldGroup}>
        <label className={s.label} htmlFor="signup-agency-website">
          Website <span className={s.optional}>(optional)</span>
        </label>
        <input
          id="signup-agency-website"
          className={s.input}
          type="url"
          autoComplete="url"
          placeholder="https://"
          value={form.agencyWebsite}
          onChange={(e) => update('agencyWebsite', e.target.value)}
        />
      </div>

      <p className={flow.note}>
        <Info size={15} aria-hidden />
        <span>
          After you finish, your application goes to review. You can sign in right away and invite agents once it is approved.
        </span>
      </p>
    </div>
  );
}
