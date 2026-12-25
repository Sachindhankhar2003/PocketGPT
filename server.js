const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const rateLimit = require('express-rate-limit');
const multer = require('multer');

// Load env - try backend/.env first, then root .env as fallback
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const { getJwtSecret } = require('./config/constants');
// Validate secret early at startup (throws in production if missing)
getJwtSecret();

const app = express();
// Trust Render / reverse-proxy headers so express-rate-limit tracks real client IPs
app.set('trust proxy', 1);
const PORT = process.env.PORT || 5000;

// Connect to MongoDB (auto-fallback to local MongoDB in dev if Atlas IP is blocked)
async function connectDatabase() {
  const primaryUri = process.env.MONGO_URI || 'mongodb://localhost:27017/chatbot';
  try {
    await mongoose.connect(primaryUri, { serverSelectionTimeoutMS: 6000 });
    console.log('MongoDB connected');
  } catch (err) {
    console.error('MongoDB connection error:', err.message);
    if (
      process.env.NODE_ENV !== 'production' &&
      primaryUri !== 'mongodb://localhost:27017/chatbot'
    ) {
      try {
        console.log('Attempting local MongoDB fallback (mongodb://localhost:27017/chatbot)...');
        await mongoose.connect('mongodb://localhost:27017/chatbot', {
          serverSelectionTimeoutMS: 4000,
        });
        console.log('Connected to local MongoDB fallback');
      } catch (localErr) {
        console.error('Local MongoDB fallback error:', localErr.message);
      }
    }
  }
}
connectDatabase();

// CORS allowlist
const envOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

const allowAllOrigins = envOrigins.includes('*');

const defaultOrigins = [
  'https://pocketgpt-ai.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const allowedOrigins = new Set([...defaultOrigins, ...envOrigins]);

app.use(cors({
  origin(origin, callback) {
    const normalized = origin ? origin.replace(/\/$/, '') : '';
    // Allow non-browser requests, Chrome Extension origins, wildcard (*), Vercel previews, and allowlisted origins
    if (
      !normalized ||
      allowAllOrigins ||
      normalized.startsWith('chrome-extension://') ||
      normalized.endsWith('.vercel.app') ||
      allowedOrigins.has(normalized)
    ) {
      return callback(null, true);
    }
    return callback(new Error('Origin not allowed by CORS'));
  },
  credentials: true,
}));

app.use(express.json({ limit: '2mb' }));

// Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { msg: 'Too many requests. Please try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { msg: 'Too many authentication attempts. Please try again later.' },
});

const guestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { msg: 'Guest rate limit reached. Sign in for higher limits or try again shortly.' },
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/chat/guest', guestLimiter);
app.use('/api/docs/guest', guestLimiter);

// Routes
const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chat');
const documentRoutes = require('./routes/document');
const analyticsRoutes = require('./routes/analytics');
const promptRoutes = require('./routes/prompts');

app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/docs', documentRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/prompts', promptRoutes);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    dbState: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    uptime: Math.round(process.uptime()),
  });
});

app.get('/', (req, res) => res.json({ status: 'ok', service: 'PocketGPT API' }));

// Global JSON error handler (Express 5)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ msg: 'File is too large. Maximum size is 10MB.' });
    }
    return res.status(400).json({ msg: err.message });
  }

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ msg: 'Invalid JSON request body' });
  }

  if (err.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ msg: 'Origin not allowed by CORS' });
  }

  console.error('Unhandled error:', err.message);
  res.status(500).json({ msg: 'Server Error' });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
