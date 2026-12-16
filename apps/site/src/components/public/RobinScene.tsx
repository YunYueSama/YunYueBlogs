export function RobinScene({ quiz = false }: { quiz?: boolean }) {
  return (
    <div className={'robin-scene' + (quiz ? ' quiz' : '')} aria-hidden="true">
      <svg viewBox="0 0 300 140" fill="currentColor">
        <path d="M50 120a101 101 0 1 1 200 0Z" opacity=".06" />
        <path d="M64 120a87 87 0 1 1 172 0" fill="none" stroke="currentColor" opacity=".16" />
        <path d="M110 31a17 17 0 1 0 18 26 19 19 0 0 1-18-26" transform="translate(-16 -4) scale(.94)" opacity=".75" />
        <path d="M63 59l1.6 5.4L70 66l-5.4 1.6L63 73l-1.6-5.4L56 66l5.4-1.6ZM216 25l1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM245 63l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z" />
        <g opacity=".55">
          <circle cx="87" cy="49" r="1.6" /><circle cx="157" cy="28" r="1.3" />
          <circle cx="185" cy="42" r="1.5" /><circle cx="37" cy="80" r="1.3" />
          <circle cx="224" cy="59" r="1" /><circle cx="128" cy="72" r="1" />
        </g>
        <path d="M6 120Q56 117 93 100T185 96Q238 116 294 120Z" opacity=".12" />
        <path d="M17 121q112 2 160-15t109 15Z" opacity=".22" />
        <path d="m39 119 9-15h-5l7-12h-3l6-14 6 14h-3l7 12h-5l9 15zm24 0 7-11h-4l8-17 7 17h-4l7 11zm166 0 8-15h-4l8-17 8 17h-4l8 15zm22 0 6-10h-3l6-13 6 13h-3l6 10z" opacity=".35" />
        {!quiz && <g>
          <path d="M84 118V95h-4l12-14h12V70l-3-1 10-19 10 19-3 1v12h17l11 14h-4v22Z" opacity=".4" />
          <path d="m105 119 1-29h-5l14-16 14 16h-5v29Z" opacity=".6" />
          <path d="M95 99v6m19-17v6m0 11v11m18-16v5" stroke="var(--bg-base)" strokeWidth="3" />
          <path d="M33 65Q90 6 156 56c21 15 37 10 32-3s-31 0-9 19q15 11 44 3" fill="none" stroke="currentColor" strokeDasharray="3 5" opacity=".5" />
        </g>}
        <path d="M9 120h282m-199 6h70m12 0h34" stroke="currentColor" strokeLinecap="round" opacity=".42" />
      </svg>
      {quiz ? <>
        <img className="robin-scene-alice" src="/images/robin/alice-quiz-c0d64ce9.webp" width={240} height={503} alt="" />
        <img className="robin-scene-bird" src="/images/robin/quiz-7d9f8753.webp" width={418} height={493} alt="" />
      </> : <img className="robin-scene-flight" src="/images/robin/avatar-43191644.webp" width={48} height={56} alt="" />}
    </div>
  );
}
