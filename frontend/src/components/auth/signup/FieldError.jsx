/* eslint-disable react/prop-types -- tiny presentational helper */
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import flow from './SignupFlow.module.css';

export default function FieldError({ id, message }) {
  const reduceMotion = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {message ? (
        <motion.p
          key={message}
          id={id}
          role="alert"
          className={flow.fieldError}
          initial={reduceMotion ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.15, ease: 'easeInOut' }}
        >
          {message}
        </motion.p>
      ) : null}
    </AnimatePresence>
  );
}
