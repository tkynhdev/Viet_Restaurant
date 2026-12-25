import { useSyncExternalStore } from 'react';
import english from './en.json' with { type: 'json' };

const key = 'restaurant-language';
const listeners = new Set();
let locale = localStorage.getItem(key) === 'en' ? 'en' : 'vi';
document.documentElement.lang = locale;

function subscribe(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
}

export function useLocale() {
    return useSyncExternalStore(subscribe, () => locale);
}

export function switchLocale() {
    locale = locale === 'vi' ? 'en' : 'vi';
    document.documentElement.lang = locale;
    localStorage.setItem(key, locale);
    listeners.forEach(callback => callback());
}

export function t(text) {
    if (locale !== 'en' || typeof text !== 'string' || !text) return text;
    const label = text.trim();
    return Object.hasOwn(english, label) ? text.replace(label, () => english[label]) : text;
}
