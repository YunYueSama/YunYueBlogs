'use client';

import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';

export default function MotionSettings({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </MotionConfig>
  );
}
