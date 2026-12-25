import { t } from '../locale';
import { useEffect, useRef, useState } from 'react';
import './VirtualTour.css'; // Import file CSS vừa tạo

let resources;
function loadTour() {
    if (resources) return resources;
    const base = 'https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum';
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = base + '.css';
    const script = document.createElement('script');
    script.src = base + '.js';
    resources = Promise.all([css, script].map(element => new Promise((resolve, reject) => {
        element.onload = resolve;
        element.onerror = reject;
        document.head.append(element);
    }))).then(() => {
        if (!window.pannellum?.viewer) throw new Error();
    }).catch(error => {
        css.remove();
        script.remove();
        resources = null;
        throw error;
    });
    return resources;
}

const VirtualTour = () => {
    const [state, setState] = useState('loading');
    useEffect(() => {
        let active = true;
        loadTour().then(() => active && setState('ready'), () => active && setState('error'));
        return () => { active = false; };
    }, []);
    if (state === 'error') return <p role="alert">{t("Không tải được tour 360°. Hãy đóng và mở lại để thử lại.")}</p>;
    if (state === 'loading') return <p role="status">{t("Đang tải tour 360°…")}</p>;
    return <TourViewer />;
};

const TourViewer = () => {
    const viewerRef = useRef(null);

    useEffect(() => {
        // Dọn dẹp container để tránh lỗi "con ruồi"
        const container = document.getElementById('panorama');
        if (container) container.innerHTML = '';

        if (window.pannellum) {
            viewerRef.current = window.pannellum.viewer('panorama', {
                "default": {
                    "firstScene": "entrance",
                    "author": "VIET RESTAURANT",
                    "sceneFadeDuration": 1500, // Hiệu ứng chuyển cảnh mượt hơn
                    "autoLoad": true,
                    "compass": true, // Hiện la bàn nếu muốn
                },
                "scenes": {
                    // --- CẢNH 1: CỔNG VÀO ---
                    "entrance": {
                        "title": t("Sảnh Chính & Cổng Vào"),
                        "hfov": 110,
                        "pitch": -3,
                        "yaw": 117,
                        "type": "equirectangular",
                        "panorama": "/images360/cong_vao.jpg",
                        "hotSpots": [
                            {
                                "pitch": -2.1,
                                "yaw": 132.9,
                                "type": "scene",
                                "text": t("Đi vào Khu Bàn Tiệc"),
                                "sceneId": "dining"
                            }
                        ]
                    },

                    // --- CẢNH 2: BÀN TIỆC (Trung tâm) ---
                    "dining": {
                        "title": t("Khu Vực Bàn Tiệc Chung"),
                        "hfov": 110,
                        "yaw": 5,
                        "type": "equirectangular",
                        "panorama": "/images360/ban_tiec.jpg",
                        "hotSpots": [
                            {
                                "pitch": -0.6,
                                "yaw": 37.1,
                                "type": "scene",
                                "text": t("Ra lại Cổng chính"),
                                "sceneId": "entrance"
                            },
                            {
                                // chỉnh tọa độ này cho khớp ảnh thật
                                "pitch": 10,
                                "yaw": 180,
                                "type": "scene",
                                "text": t("Vào Phòng VIP"), // Dẫn sang cảnh 3
                                "sceneId": "vip"
                            }
                        ]
                    },

                    // --- CẢNH 3: PHÒNG VIP (MỚI) ---
                    "vip": {
                        "title": t("Phòng VIP Sang Trọng"),
                        "hfov": 100,
                        "yaw": 0,
                        "type": "equirectangular",
                        "panorama": "/images360/phong_vip.jpg",
                        "hotSpots": [
                            {
                                "pitch": 0,    
                                "yaw": 180, 
                                "type": "scene",
                                "text": t("Trở ra Bàn tiệc chung"),
                                "sceneId": "dining"
                            }
                        ]
                    }
                }
            });
        }

        // Cleanup
        return () => {
            if (viewerRef.current && typeof viewerRef.current.destroy === 'function') {
                try { viewerRef.current.destroy(); } catch { /* Viewer may already be disposed. */ }
            }
            if (container) container.innerHTML = '';
            viewerRef.current = null;
        };
    }, []);

    return (
        <div className="vr-container-wrapper">
            <div id="panorama"></div>
        </div>
    );
};

export default VirtualTour;