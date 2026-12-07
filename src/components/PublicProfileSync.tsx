import { useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTrades } from '../hooks/useTrades';
import { useFuturesTrades } from '../hooks/useFuturesTrades';
import { normalize } from '../lib/coachContext';
import { buildSnapshot, canon, readSettings } from '../lib/publicProfile';
import { saveSnapshot, useMyProfile, type MyProfile } from '../lib/publicProfileStore';

/** Loads trades only for someone who has a published page, then refreshes its numbers when they change */
function Refresh({ userId, row }: { userId: string; row: MyProfile }) {
  const { trades: cfd, loading: a } = useTrades();
  const { trades: fut, loading: b } = useFuturesTrades();
  const snap = useMemo(() => buildSnapshot(normalize({ cfd, fut }), readSettings(row.settings)), [cfd, fut, row.settings]);
  const stale = !a && !b && canon(snap) !== canon(row.snapshot);
  useEffect(() => {
    if (!stale) return;
    // A pause, so a burst of edits or a slow first load is sent once
    const t = setTimeout(() => { saveSnapshot(userId, snap); }, 5000);
    return () => clearTimeout(t);
  }, [stale, snap, userId]);
  return null;
}

/** Keeps a published profile up to date while its owner uses the app */
export function PublicProfileSync() {
  const { user } = useAuth();
  const mine = useMyProfile(user?.id);
  if (!user?.id || mine.state !== 'ready' || !mine.row?.published) return null;
  return <Refresh userId={user.id} row={mine.row} />;
}
