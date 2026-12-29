export function proposal(items, menu, cart) {
    if (!Array.isArray(items) || !items.length || items.length > 12) return null;
    const seen = new Set();
    const result = [];
    for (const item of items) {
        const {id,quantity} = item ?? {};
        if (!Number.isSafeInteger(id) || seen.has(id) ||
            !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99) return null;
        const dish = menu.find(row => row.id === id && row.isAvailable);
        const existing = cart.find(row => row.id === id);
        if (!dish || (existing?.quantity ?? 0) + quantity > 99) return null;
        seen.add(id);
        result.push({id,quantity,name:dish.name,price:dish.price});
    }
    return result;
}
