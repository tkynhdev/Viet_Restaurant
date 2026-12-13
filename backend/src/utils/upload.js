const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { storage: cloudinaryStorage, isCloudinaryConfigured } = require('../../config/cloudinary');

const uploadsDir = path.join(__dirname, '../../uploads');

const localStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        if (!fs.existsSync(uploadsDir)) {
            fs.mkdirSync(uploadsDir, { recursive: true });
        }
        cb(null, uploadsDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname).toLowerCase());
    }
});

// Filter: Chỉ cho phép file ảnh
const fileFilter = (req, file, cb) => {
    const allowedTypes = /jpeg|jpg|png|gif|webp/;
    const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
    const mimetype = allowedTypes.test(file.mimetype);

    if (mimetype && extname) {
        return cb(null, true);
    } else {
        cb(new Error('Chỉ được phép upload file ảnh (jpeg, jpg, png, gif, webp)!'));
    }
};

const upload = multer({
    storage: isCloudinaryConfigured && cloudinaryStorage ? cloudinaryStorage : localStorage,
    limits: { fileSize: 5 * 1024 * 1024 }, // Giới hạn 5MB
    fileFilter: fileFilter
});

module.exports = upload;
