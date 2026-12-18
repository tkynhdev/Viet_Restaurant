import { createContext, useState, useContext, useEffect, useCallback } from 'react';

const CartContext = createContext();

export const CartProvider = ({ children }) => {
    const [cart, setCart] = useState(() => {
        const savedCart = localStorage.getItem('cart');
        return savedCart ? JSON.parse(savedCart) : [];
    });

    useEffect(() => {
        localStorage.setItem('cart', JSON.stringify(cart));
    }, [cart]);

    // Thêm món (Mặc định sẽ được Tick chọn luôn: checked: true)
    const addToCart = (product) => {
        setCart((prev) => {
            const existing = prev.find((item) => item.id === product.id);
            if (existing) {
                return prev.map((item) =>
                    item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
                );
            }
            return [...prev, { ...product, quantity: 1, checked: true }];
        });
    };

    // Giảm số lượng
    const decreaseQuantity = (id) => {
        setCart((prev) => {
            return prev.map(item => {
                if (item.id === id) return { ...item, quantity: item.quantity - 1 };
                return item;
            }).filter(item => item.quantity > 0);
        });
    };

    const removeFromCart = (id) => {
        setCart((prev) => prev.filter((item) => item.id !== id));
    };

    const removeOrderedItems = useCallback(items => {
        const quantities = new Map(items.map(({ id, quantity }) => [id, quantity]));
        setCart(current => current.map(item => quantities.has(item.id)
            ? { ...item, quantity: item.quantity - quantities.get(item.id) }
            : item
        ).filter(item => item.quantity > 0));
    }, []);

    // --- HÀM MỚI QUAN TRỌNG: Đảo trạng thái Tick ---
    const toggleCheck = (id) => {
        setCart(prev => prev.map(item =>
            item.id === id ? { ...item, checked: !item.checked } : item
        ));
    };

    const setAllChecked = useCallback((checked) => {
        const nextChecked = Boolean(checked);
        setCart(prev => prev.map(item => ({ ...item, checked: nextChecked })));
    }, []);

    // Tính tổng tiền (CHỈ TÍNH NHỮNG MÓN CÓ checked = true)
    const totalPrice = cart
        .filter(item => item.checked)
        .reduce((sum, item) => sum + item.price * item.quantity, 0);

    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

    return (
        <CartContext.Provider value={{ cart, addToCart, decreaseQuantity, removeFromCart, removeOrderedItems, toggleCheck, setAllChecked, totalPrice, totalItems }}>
            {children}
        </CartContext.Provider>
    );
};

// Keep the provider and its hook together as the public cart API.
// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext);