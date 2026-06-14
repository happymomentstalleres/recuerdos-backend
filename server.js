require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const mongoose   = require('mongoose');
const { v2: cloudinary } = require('cloudinary');
const multer     = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');

const app = express();

// ── Cloudinary ────────────────────────────────────────────────────────────
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ── MongoDB ───────────────────────────────────────────────────────────────
mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('✅ MongoDB conectado'))
  .catch(err => console.error('❌ MongoDB error:', err.message));

// ── Schemas ───────────────────────────────────────────────────────────────
const SaveSchema = new mongoose.Schema({
  saveId:    { type: String, default: 'main' },
  chapter:   { type: Number, default: 0 },
  done:      { type: [Number], default: [] },
  collected: { type: Number, default: 0 },
  updatedAt: { type: Date,   default: Date.now },
});

const PhotoSchema = new mongoose.Schema({
  type:      { type: String, enum: ['album','carta'], required: true },
  url:       { type: String, required: true },
  publicId:  { type: String, required: true },
  caption:   { type: String, default: '' },
  order:     { type: Number, default: 0 },
  createdAt: { type: Date,   default: Date.now },
});

const Save  = mongoose.model('Save',  SaveSchema);
const Photo = mongoose.model('Photo', PhotoSchema);

// ── CORS ──────────────────────────────────────────────────────────────────
app.use(cors({
  origin: [
    process.env.FRONTEND_URL || '',
    'http://localhost:3000',
    'http://localhost:5173',
    /\.vercel\.app$/,
  ],
  credentials: true,
}));
app.use(express.json({ limit: '10mb' }));

// ── Multer → Cloudinary ───────────────────────────────────────────────────
function makeStorage(folder) {
  return new CloudinaryStorage({
    cloudinary,
    params: async (req, file) => ({
      folder:          `recuerdos/${folder}`,
      allowed_formats: ['jpg','jpeg','png','webp','heic'],
      transformation:  [{ width: 1400, crop: 'limit', quality: 'auto' }],
    }),
  });
}

const uploadAlbum = multer({ storage: makeStorage('album') });
const uploadCarta = multer({ storage: makeStorage('cartas') });

// ── ROUTES ────────────────────────────────────────────────────────────────

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date() }));

// ── Save game ─────────────────────────────────────────────────────────────
app.get('/api/save', async (req, res) => {
  try {
    const save = await Save.findOne({ saveId: 'main' });
    res.json(save || { chapter: 0, done: [], collected: 0 });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/save', async (req, res) => {
  try {
    const { chapter, done, collected } = req.body;
    const save = await Save.findOneAndUpdate(
      { saveId: 'main' },
      { chapter, done, collected, updatedAt: new Date() },
      { upsert: true, new: true }
    );
    res.json({ ok: true, save });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Album photos ──────────────────────────────────────────────────────────
app.get('/api/photos/album', async (req, res) => {
  try {
    const photos = await Photo.find({ type: 'album' }).sort({ order: 1, createdAt: 1 });
    res.json(photos);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/photos/album', uploadAlbum.array('photos', 20), async (req, res) => {
  try {
    const saved = await Promise.all(req.files.map((f, i) =>
      Photo.create({
        type:     'album',
        url:      f.path,
        publicId: f.filename,
        caption:  req.body.caption || f.originalname.replace(/\.[^.]+$/, ''),
        order:    Date.now() + i,
      })
    ));
    res.json({ ok: true, photos: saved });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/photos/album/:id', async (req, res) => {
  try {
    const photo = await Photo.findById(req.params.id);
    if (!photo) return res.status(404).json({ error: 'No encontrada' });
    await cloudinary.uploader.destroy(photo.publicId);
    await photo.deleteOne();
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Cartas ────────────────────────────────────────────────────────────────
app.get('/api/photos/cartas', async (req, res) => {
  try {
    const photos = await Photo.find({ type: 'carta' }).sort({ order: 1, createdAt: 1 });
    res.json(photos);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/photos/cartas', uploadCarta.array('photos', 20), async (req, res) => {
  try {
    const saved = await Promise.all(req.files.map((f, i) =>
      Photo.create({
        type:     'carta',
        url:      f.path,
        publicId: f.filename,
        caption:  req.body.caption || f.originalname.replace(/\.[^.]+$/, ''),
        order:    Date.now() + i,
      })
    ));
    res.json({ ok: true, photos: saved });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/photos/cartas/:id', async (req, res) => {
  try {
    const photo = await Photo.findById(req.params.id);
    if (!photo) return res.status(404).json({ error: 'No encontrada' });
    await cloudinary.uploader.destroy(photo.publicId);
    await photo.deleteOne();
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Start ─────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`🚀 Servidor en puerto ${PORT}`));
