'use client';
import { useEffect } from 'react';
import { clearDrafts } from './drafts';
export function ClearAccountDrafts() {
  useEffect(() => {
    void clearDrafts().catch(() => {});
  }, []);
  return null;
}
