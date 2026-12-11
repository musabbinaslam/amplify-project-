/* eslint-disable react/prop-types -- internal signup step; single call site */
import { Link } from 'react-router-dom';
import { ArrowRight, Building2, Check, Headset, Ticket } from 'lucide-react';
import { TRACK_CARDS } from './signupConfig';
import flow from './SignupFlow.module.css';

const ICONS = { agent: Headset, agency: Building2 };

export default function TrackChooser({ onSelect }) {
  return (
    <div className={flow.chooser}>
      <div className={flow.trackCards} role="list">
        {TRACK_CARDS.map((card) => {
          const Icon = ICONS[card.id];
          return (
            <button
              key={card.id}
              type="button"
              role="listitem"
              className={flow.trackCard}
              onClick={() => onSelect(card.id)}
            >
              <span className={flow.trackIcon} aria-hidden>
                <Icon size={22} strokeWidth={1.8} />
              </span>
              <span className={flow.trackText}>
                <span className={flow.trackTitle}>{card.title}</span>
                <span className={flow.trackDesc}>{card.description}</span>
                <span className={flow.trackPoints}>
                  {card.points.map((p) => (
                    <span key={p} className={flow.trackPoint}>
                      <Check size={12} strokeWidth={2.6} aria-hidden /> {p}
                    </span>
                  ))}
                </span>
              </span>
              <ArrowRight className={flow.trackArrow} size={18} aria-hidden />
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className={flow.joinLink}
        onClick={() => onSelect('join')}
      >
        <Ticket size={15} aria-hidden />
        <span>Have an invite code?</span>
        <span className={flow.joinLinkStrong}>Join an agency</span>
      </button>

      <p className={flow.footer}>
        Already have an account?{' '}
        <Link to="/login" className={flow.footerLink}>Sign in</Link>
      </p>
    </div>
  );
}
