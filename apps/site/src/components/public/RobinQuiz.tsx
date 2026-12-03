'use client';
import { useState, useEffect } from 'react';
import { Bird } from 'lucide-react';
import {
  newRobinRound,
  restoreRobinTimedRound,
  robinQuestions,
  robinScore,
  type RobinRound,
} from './robin-quiz';

export default function Quiz() {
  const [round, change] = useState<RobinRound | null>(null);
  const [restored, ready] = useState(false);
  useEffect(() => {
    try {
      change(
        restoreRobinTimedRound(JSON.parse(sessionStorage.getItem('robin-quiz-session-v1') || 'null')),
      );
    } catch {
      /* New round remains available. */
    }
    ready(true);
  }, []);
  useEffect(() => {
    if (!restored) return;
    try {
      if (!round || round.index >= round.ids.length) sessionStorage.removeItem('robin-quiz-session-v1');
      else
        sessionStorage.setItem('robin-quiz-session-v1', JSON.stringify({ round, savedAt: Date.now() }));
    } catch {
      /* Round remains in this tab. */
    }
  }, [round, restored]);
  if (!round)
    return (
      <div className="robin-quiz">
        <Bird size={35} />
        <h3>罗宾有珠五题小考</h3>
        <p>从《魔法使之夜》番外六节中抽五题，各节不重复。答完可看解析，题目涉及番外设定。</p>
        <button className="shell-primary" onClick={() => change(newRobinRound())}>
          开始小考
        </button>
      </div>
    );
  if (round.index >= round.ids.length)
    return (
      <div className="robin-quiz">
        <h3>答对 {robinScore(round)} / 5 题</h3>
        <ol>
          {round.ids.map((id) => {
            const q = robinQuestions.find((x) => x.id === id)!;
            return (
              <li key={id}>
                <strong>{q.question}</strong>
                <p>
                  {q.choices[q.answer]} · {q.explanation}
                </p>
              </li>
            );
          })}
        </ol>
        <button className="shell-primary" onClick={() => change(newRobinRound())}>
          再来五题
        </button>
      </div>
    );
  const q = robinQuestions.find((item) => item.id === round.ids[round.index])!;
  const answer = round.answers[q.id];
  return (
    <div className="robin-quiz">
      <small>第 {round.index + 1} / 5 题</small>
      <h3>{q.question}</h3>
      <div className="robin-answers">
        {q.choices.map((option, i) => (
          <button
            type="button"
            key={option}
            disabled={answer !== undefined}
            data-correct={answer !== undefined && i === q.answer}
            aria-pressed={answer === i}
            onClick={() => change({ ...round, answers: { ...round.answers, [q.id]: i } })}
          >
            {option}
          </button>
        ))}
      </div>
      {answer !== undefined && (
        <div role="status">
          <p>
            <strong>
              {answer === q.answer ? '答对了。' : '正确答案是「' + q.choices[q.answer] + '」。'}
            </strong>
            {q.explanation}
          </p>
          <a href={q.source} target="_blank" rel="noreferrer">
            {q.sourceLabel}
          </a>{' '}
          <button className="shell-primary" onClick={() => change({ ...round, index: round.index + 1 })}>
            {round.index === 4 ? '查看成绩' : '下一题'}
          </button>
        </div>
      )}
    </div>
  );
}
