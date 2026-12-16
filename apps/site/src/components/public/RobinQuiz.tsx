'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Lightbulb, RotateCcw, X } from 'lucide-react';
import { RobinScene } from './RobinScene';
import {
  newRobinRound, restoreRobinTimedRound, robinQuestions, robinScore, type RobinRound,
} from './robin-quiz';

const sessionKey = 'robin-quiz-session-v1';

function restoreRound() {
  try {
    return restoreRobinTimedRound(JSON.parse(sessionStorage.getItem(sessionKey) || 'null'));
  } catch {
    return null;
  }
}

export default function Quiz() {
  const [round, change] = useState<RobinRound | null>(restoreRound);
  const panel = useRef<HTMLDivElement>(null);
  const q = round && robinQuestions.find(item => item.id === round.ids[round.index]);
  const answer = q && round?.answers[q.id];
  const answered = answer !== undefined;

  useEffect(() => {
    try {
      if (!round || round.index >= round.ids.length) sessionStorage.removeItem(sessionKey);
      else sessionStorage.setItem(sessionKey, JSON.stringify({ round, savedAt: Date.now() }));
    } catch { /* The current round can still be played without storage. */ }
  }, [round]);

  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.scrollTop = answered ? el.scrollHeight : 0;
  }, [q, answered]);

  if (!round)
    return (
      <div className="robin-quiz">
        <div className="robin-intro">
          <RobinScene quiz />
          <h3>洋馆五题小考</h3>
          <p>罗宾出题，有珠监考。<br />从《魔法使之夜》番外「三千问」的<br />六节中抽取五题，每节最多一题。</p>
          <button className="robin-primary" type="button" onClick={() => change(newRobinRound())}>
            开始小考<ArrowRight size={17} />
          </button>
          <small>含番外剧透 · 每题都有提示和解析</small>
        </div>
      </div>
    );

  if (!q)
    return (
      <div className="robin-quiz" ref={panel}>
        <h3 className="robin-score" aria-live="polite">答对 {robinScore(round)} / 5 题</h3>
        <div className="robin-review">
          {round.ids.map((id, index) => {
            const item = robinQuestions.find(x => x.id === id)!;
            const selected = round.answers[id];
            const correct = selected === item.answer;
            return (
              <details key={id}>
                <summary>
                  {correct ? <Check size={17} aria-label="答对" /> : <X size={17} aria-label="答错" />}
                  <span>{index + 1}. {item.question}</span><ChevronDown size={16} />
                </summary>
                {!correct && <p>你的选择是「{item.choices[selected]}」</p>}
                <p><strong>正确答案为「{item.choices[item.answer]}」</strong><br />{item.explanation}</p>
                <a href={item.source} target="_blank" rel="noreferrer">{item.sourceLabel}<ArrowUpRight size={14} /></a>
              </details>
            );
          })}
        </div>
        <button className="robin-primary" type="button" onClick={() => change(newRobinRound())}>
          <RotateCcw size={16} />再来五题
        </button>
      </div>
    );

  return (
    <div className="robin-quiz" ref={panel}>
      <div className="robin-step">
        <span>第 {round.index + 1} / 5 题</span>
        <div aria-hidden="true">{round.ids.map((id, i) => (
          <i key={id} data-active={i <= round.index} />
        ))}</div>
      </div>
      <h3 aria-live="polite">{q.question}</h3>
      <div key={q.id} className="robin-answers">
        {q.choices.map((option, i) => (
          <button
            type="button" key={option} disabled={answered}
            data-correct={answered && i === q.answer}
            aria-pressed={answer === i}
            onClick={() => change({ ...round, answers: { ...round.answers, [q.id]: i } })}
          >
            <span>{'ABC'[i]}</span>{option}
            {answered && (i === q.answer ? <Check size={17} /> : answer === i && <X size={17} />)}
          </button>
        ))}
      </div>
      {answered ? (
        <>
          <div className="robin-explanation" role="status">
            <strong>{answer === q.answer ? '答对了！' : '正确答案是 ' + 'ABC'[q.answer] + '。'}</strong>
            {q.explanation}
          </div>
          <div className="robin-next">
            <a href={q.source} target="_blank" rel="noreferrer">{q.sourceLabel}<ArrowUpRight size={14} /></a>
            <button type="button" className="robin-primary" onClick={() => change({ ...round, index: round.index + 1 })}>
              {round.index === round.ids.length - 1 ? '查看成绩' : '下一题'}<ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <details className="robin-hint">
          <summary><Lightbulb size={15} />给点提示<ChevronDown size={14} /></summary>
          <p>{q.hint}</p>
        </details>
      )}
    </div>
  );
}
