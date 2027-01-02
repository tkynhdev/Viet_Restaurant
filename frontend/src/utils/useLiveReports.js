import { useEffect, useState } from 'react';
import { createAuthenticatedSocket } from './authenticatedSocket';
import { subscribeUpdates } from './liveUpdates';

export function useLiveReports(topic, paused = false) {
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!topic) return;
        return subscribeUpdates(createAuthenticatedSocket(), topic, () => setRevision(n => n + 1));
    }, [topic]);
    // Never replace a confirmation's receipt count while the cashier is counting.
    const [frozen, setFrozen] = useState(null);
    if (paused && frozen === null) setFrozen(revision);
    if (!paused && frozen !== null) setFrozen(null);
    return frozen ?? revision;
}
