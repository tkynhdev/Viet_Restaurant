import dishes from './dishes.json' with { type: 'json' };

const key = name => name.trim().normalize('NFC').toLowerCase();
const translations = new Map(Object.entries(dishes).map(([vi, en]) => [key(vi), en]));

export function dishName(name, locale) {
    return locale === 'en' && name ? translations.get(key(name)) ?? name : name;
}

const fold = text => key(text).normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd');

export function dishFilter(search) {
    const query = fold(search);
    return name => !query || fold(name).includes(query) || fold(dishName(name, 'en')).includes(query);
}
