/* eslint-disable react/prop-types -- internal signup step; single call site */
import { STEP_LABEL } from './signupConfig';
import flow from './SignupFlow.module.css';

export default function SignupProgress({ steps, current, trackLabel, action }) {
  const index = Math.max(0, steps.indexOf(current));
  return (
    <div className={flow.progress}>
      <div className={flow.progressMeta}>
        {action}
        <span className={flow.progressLabel}>
          <span className={flow.progressTrackName}>{trackLabel}</span>
          <span aria-hidden> · </span>
          Step {index + 1} of {steps.length}
        </span>
      </div>
      <div
        className={flow.progressTrack}
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={steps.length}
        aria-valuenow={index + 1}
        aria-valuetext={`Step ${index + 1} of ${steps.length}: ${STEP_LABEL[current]}`}
      >
        {steps.map((step, i) => (
          <span key={step} className={flow.progressSegment} data-done={i <= index ? 'true' : undefined} />
        ))}
      </div>
    </div>
  );
}
