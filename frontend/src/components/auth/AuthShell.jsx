/* eslint-disable react/prop-types -- internal shell; brand + children are stable call sites */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Sun, Moon } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useUIStore } from '../../store/uiStore';
import CallDeskPreview from '../marketing/CallDeskPreview';
import LightRibbons from '../marketing/LightRibbons';
import classes from './AuthShell.module.css';

const SHOWCASE_POINTS = ['Take calls in your browser', 'Priced up front', 'Every call tracked'];
const MIN_FIT = 0.7;

const FIT_SETTLE_MS = 450;

/**
 * Scales the card content down (CSS zoom) until it fits the space beside the top bar,
 * so neither the page nor the card has to scroll. Below MIN_FIT the card scrolls instead.
 * fitKey remounts the pass and allows grow again (e.g. referral banner gone on a later step).
 * Within one key, after a short settle, scale only shrinks so mid-transition height dips don't bounce.
 */
function useFitToHeight(splitRef, scrollRef, innerRef, fitKey) {
  useLayoutEffect(() => {
    const split = splitRef.current;
    const scroller = scrollRef.current;
    const inner = innerRef.current;
    if (!split || !scroller || !inner || typeof ResizeObserver === 'undefined') return undefined;

    let frame = 0;
    let splitHeight = split.clientHeight;
    let growUntil = performance.now() + FIT_SETTLE_MS;
    // Start each key from natural size so a shorter step can grow back after a taller one.
    inner.style.zoom = '';
    const fit = () => {
      if (split.clientHeight !== splitHeight) {
        splitHeight = split.clientHeight;
        growUntil = performance.now() + FIT_SETTLE_MS;
      }
      const cs = getComputedStyle(scroller);
      const padding = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
      const available = splitHeight - padding - 6;
      const current = parseFloat(inner.style.zoom) || 1;
      // scrollHeight ignores transforms on the panel, unlike getBoundingClientRect.
      const visual = scroller.scrollHeight - padding;
      if (!visual || available <= 0) return;
      let next = Math.min(1, Math.max(MIN_FIT, (current * available) / visual));
      if (performance.now() > growUntil) next = Math.min(next, current);
      if (Math.abs(next - current) > 0.004) inner.style.zoom = next >= 1 ? '' : next.toFixed(3);
      scroller.dataset.overflow = String(next <= MIN_FIT && (visual / current) * MIN_FIT > available);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };

    fit();
    const observer = new ResizeObserver(schedule);
    observer.observe(split);
    observer.observe(inner);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [splitRef, scrollRef, innerRef, fitKey]);
}

export default function AuthShell({ brand, fitKey, children }) {
  const reduceMotion = useReducedMotion();
  const theme = useUIStore((s) => s.theme);
  const toggleTheme = useUIStore((s) => s.toggleTheme);
  const rootRef = useRef(null);
  const frameRef = useRef(0);
  const splitRef = useRef(null);
  const scrollRef = useRef(null);
  const innerRef = useRef(null);

  useFitToHeight(splitRef, scrollRef, innerRef, fitKey);

  useEffect(() => () => cancelAnimationFrame(frameRef.current), []);

  // Cursor spotlight + gentle tilt of the call-desk preview.
  const handlePointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    const el = rootRef.current;
    if (!el) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(() => {
      el.style.setProperty('--mx', `${clientX}px`);
      el.style.setProperty('--my', `${clientY}px`);
      el.style.setProperty('--px', (clientX / window.innerWidth - 0.5).toFixed(3));
      el.style.setProperty('--py', (clientY / window.innerHeight - 0.5).toFixed(3));
    });
  };

  const themeLabel = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <div ref={rootRef} className={`appAmbient ${classes.authAmbient}`} onPointerMove={handlePointerMove}>
      <span className={classes.spotlight} aria-hidden />
      <div className={classes.page}>
        <LightRibbons />
        <div className={classes.gridOverlay} aria-hidden />

        <header className={classes.topBar}>
          <Link to="/" className={classes.logo}>
            <img src="/logo.png" alt="Callsflow logo" className={classes.logoImg} loading="eager" decoding="async" />
            <span className={classes.logoText}>CALLSFLOW</span>
          </Link>
          <div className={classes.topActions}>
            <Link to="/" className={classes.backLink}>
              <ArrowLeft size={16} aria-hidden />
              <span>Back to site</span>
            </Link>
            <button
              type="button"
              className={classes.themeToggle}
              onClick={toggleTheme}
              title={themeLabel}
              aria-label={themeLabel}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <div ref={splitRef} className={classes.split}>
          <aside className={classes.showcase} aria-label="CallsFlow in action">
            <CallDeskPreview className={classes.preview} />
            <div className={classes.showcaseCopy}>
              <h2>Live, exclusive inbound calls, routed to your license map.</h2>
              <ul>
                {SHOWCASE_POINTS.map((p) => (
                  <li key={p}><Check size={16} strokeWidth={2.6} aria-hidden /> {p}</li>
                ))}
              </ul>
            </div>
          </aside>

          <motion.div
            className={`glass ${classes.formPanel}`}
            // Keep opacity at 1 so the form is never blank on first paint; only lift into place.
            initial={reduceMotion ? false : { y: 14 }}
            animate={{ y: 0 }}
            transition={{
              duration: reduceMotion ? 0 : 0.45,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            <div ref={scrollRef} className={classes.panelScroll}>
              <div ref={innerRef} className={classes.panelInner}>
                {brand ? <div className={classes.brand}>{brand}</div> : null}
                {children}
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
