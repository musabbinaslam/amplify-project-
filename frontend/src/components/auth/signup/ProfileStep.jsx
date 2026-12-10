/* eslint-disable react/prop-types -- internal signup step; single call site */
import { COUNTRY_DIAL_CODES } from '../../../constants/countryDialCodes';
import FieldError from './FieldError';
import { FIELD_IDS, HEAR_ABOUT_OPTIONS, SPENDING_OPTIONS, VERTICALS } from './signupConfig';
import s from '../../../pages/SignupPage.module.css';
import flow from './SignupFlow.module.css';

function PillGroup({ name, label, options, value, onChange, error, idFor, inline = false }) {
  return (
    <div className={`${s.fieldGroup} ${s.spanFull} ${inline ? flow.pillInline : ''}`}>
      <div className={flow.labelRow}>
        <span className={s.label} id={`${name}-label`}>
          {label}
          <span className={s.required}>*</span>
        </span>
        <FieldError id={`${name}-error`} message={error} />
      </div>
      <div
        className={s.verticalsWrap}
        role="radiogroup"
        aria-labelledby={`${name}-label`}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${name}-error` : undefined}
      >
        {options.map((opt, i) => (
          <label key={opt} className={`${s.verticalPill} ${error ? flow.invalid : ''}`}>
            <input
              id={idFor(opt, i)}
              className={s.radioInput}
              type="radio"
              name={name}
              value={opt}
              checked={value === opt}
              onChange={(e) => onChange(e.target.value)}
            />
            {opt}
          </label>
        ))}
      </div>
    </div>
  );
}

export default function ProfileStep({ form, update, errors }) {
  const selectClass = (field) => `${s.select} ${errors[field] ? flow.invalid : ''}`;

  return (
    <div className={s.formGrid}>
      <div className={`${s.fieldGroup} ${s.spanFull}`}>
        <div className={flow.labelRow}>
          <label className={s.label} htmlFor={FIELD_IDS.phone}>
            Phone
            <span className={s.required}>*</span>
          </label>
          <FieldError id={`${FIELD_IDS.phone}-error`} message={errors.phone} />
        </div>
        <div className={`${s.phoneRow} ${errors.phone ? flow.invalid : ''}`}>
          <select
            className={s.countrySelect}
            value={form.phoneCountry}
            onChange={(e) => update('phoneCountry', e.target.value)}
            aria-label="Country"
          >
            {COUNTRY_DIAL_CODES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.dial})
              </option>
            ))}
          </select>
          <input
            id={FIELD_IDS.phone}
            className={s.phoneInput}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="Mobile number (no country code)"
            value={form.phone}
            onChange={(e) => update('phone', e.target.value)}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? `${FIELD_IDS.phone}-error` : undefined}
          />
        </div>
      </div>

      <div className={s.fieldGroup}>
        <div className={flow.labelRow}>
          <label className={s.label} htmlFor={FIELD_IDS.weeklySpend}>
            Weekly call spend
            <span className={s.required}>*</span>
          </label>
          <FieldError id={`${FIELD_IDS.weeklySpend}-error`} message={errors.weeklySpend} />
        </div>
        <select
          id={FIELD_IDS.weeklySpend}
          className={selectClass('weeklySpend')}
          value={form.weeklySpend}
          onChange={(e) => update('weeklySpend', e.target.value)}
          aria-invalid={Boolean(errors.weeklySpend)}
          aria-describedby={errors.weeklySpend ? `${FIELD_IDS.weeklySpend}-error` : undefined}
        >
          <option value="" disabled>Select an option</option>
          {SPENDING_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>

      <div className={s.fieldGroup}>
        <div className={flow.labelRow}>
          <label className={s.label} htmlFor={FIELD_IDS.hearAbout}>
            How did you hear about us?
            <span className={s.required}>*</span>
          </label>
          <FieldError id={`${FIELD_IDS.hearAbout}-error`} message={errors.hearAbout} />
        </div>
        <select
          id={FIELD_IDS.hearAbout}
          className={selectClass('hearAbout')}
          value={form.hearAbout}
          onChange={(e) => update('hearAbout', e.target.value)}
          aria-invalid={Boolean(errors.hearAbout)}
          aria-describedby={errors.hearAbout ? `${FIELD_IDS.hearAbout}-error` : undefined}
        >
          <option value="" disabled>Select an option</option>
          {HEAR_ABOUT_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>

      <PillGroup
        name="usedInbound"
        label="Used inbound calls before?"
        options={['Yes', 'No']}
        value={form.usedInbound}
        onChange={(v) => update('usedInbound', v)}
        error={errors.usedInbound}
        idFor={(opt) => `signup-inbound-${opt.toLowerCase()}`}
        inline
      />

      <PillGroup
        name="verticals"
        label="Vertical interest"
        options={VERTICALS}
        value={form.verticals}
        onChange={(v) => update('verticals', v)}
        error={errors.verticals}
        idFor={(_opt, i) => `signup-vertical-${i}`}
      />
    </div>
  );
}
