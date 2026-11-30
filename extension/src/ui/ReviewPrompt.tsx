import { useEffect, useState } from 'react';

import {
  FEEDBACK_URL,
  REVIEWS_URL,
  chooseReview,
  dismissReview,
  recordReviewSuccess,
  reviewDue,
  saveReviewState,
  type ReviewState,
} from '../growth/review';
import { Icon } from './Icon';

const CHROME = import.meta.env.BROWSER === 'chrome';

export function ReviewPrompt(props: { tr: boolean; messageId: string; ok: boolean }) {
  const [state, setState] = useState<ReviewState | null>(null);
  const [due, setDue] = useState(false);

  useEffect(() => {
    let alive = true;
    void recordReviewSuccess(props.messageId, props.ok)
      .then((next) => {
        if (!alive) return;
        const now = Date.now();
        const showing = CHROME && reviewDue(next, now);
        const shown = showing ? dismissReview(next, now) : next;
        if (showing) void saveReviewState(shown).catch(() => undefined);
        setState(shown);
        setDue(showing);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [props.messageId, props.ok]);

  if (!CHROME || !state || !due) return null;

  const settle = (next: ReviewState) => {
    setState(next);
    setDue(reviewDue(next, Date.now()));
    void saveReviewState(next).catch(() => undefined);
  };

  const open = (choice: 'rate' | 'feedback') => {
    settle(chooseReview(state, choice));
    window.open(choice === 'rate' ? REVIEWS_URL : FEEDBACK_URL, '_blank', 'noopener,noreferrer');
  };

  return (
    <section className="card review-card" aria-label={props.tr ? 'Kriko işine yaradı mı?' : 'Is Kriko useful?'}>
      <span className="review-card-text">{props.tr ? 'Kriko işine yaradı mı?' : 'Is Kriko useful?'}</span>
      <div className="review-card-actions">
        <button type="button" className="button small" onClick={() => open('rate')}>
          {props.tr ? 'Evet, puan ver' : 'Yes, rate it'}
        </button>
        <button type="button" className="button ghost small" onClick={() => open('feedback')}>
          {props.tr ? 'Pek değil' : 'Not really'}
        </button>
      </div>
      <button
        type="button"
        className="review-card-close"
        aria-label={props.tr ? 'Kapat' : 'Close'}
        onClick={() => settle(dismissReview(state, Date.now()))}
      >
        <Icon name="close" size={14} />
      </button>
    </section>
  );
}
