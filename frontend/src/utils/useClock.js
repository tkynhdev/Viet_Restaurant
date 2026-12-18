import { useEffect, useState } from 'react';

export function useClock() {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 15000);
        return () => clearInterval(timer);
    }, []);
    return now;
}

export function minutesSince(now, date) {
    return Math.max(0, Math.floor((now - Date.parse(date)) / 60000));
}
