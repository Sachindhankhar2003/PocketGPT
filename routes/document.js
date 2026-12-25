const express = require('express');
const mongoose = require('mongoose');
const path = require('path');
const router = express.Router();
const multer = require('multer');
const { PDFParse } = require('pdf-parse');
const auth = require('../middleware/auth');
const Chat = require('../models/Chat');
const User = require('../models/User');
const {
  MAX_DOC_CHARS_PER_FILE,
  MAX_TOTAL_CONTEXT_CHARS,
  sanitizeFilename,
} = require('../config/constants');

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt']);

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

async function extractTextFromUpload(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = file.mimetype;

  const isPdf = mime === 'application/pdf' || (ext === '.pdf' && (!mime || mime === 'application/octet-stream'));
  const isTxt = mime === 'text/plain' || (ext === '.txt' && (!mime || mime === 'application/octet-stream'));

  if (!ALLOWED_EXTENSIONS.has(ext) && !isPdf && !isTxt) {
    const err = new Error('Unsupported file type. Use PDF or TXT.');
    err.status = 400;
    throw err;
  }

  if (isPdf) {
    const parser = new PDFParse({ data: file.buffer });
    try {
      const result = await parser.getText();
      return result.text || '';
    } finally {
      await parser.destroy();
    }
  }

  if (isTxt) {
    return file.buffer.toString('utf-8');
  }

  const err = new Error('Unsupported file type. Use PDF or TXT.');
  err.status = 400;
  throw err;
}

function buildContextAttachment(safeName, parsedText, remainingChars) {
  if (remainingChars <= 0) {
    return '';
  }
  const header = `\n--- Uploaded Document: ${safeName} ---\n`;
  const allowedBodyChars = Math.max(0, Math.min(MAX_DOC_CHARS_PER_FILE, remainingChars - header.length));
  if (allowedBodyChars <= 0) {
    return '';
  }
  let body = parsedText.substring(0, allowedBodyChars);
  if (parsedText.length > allowedBodyChars) {
    body += '\n...[Text truncated due to length]...';
  }
  return header + body;
}

// @route   POST /api/docs/guest/parse
// @desc    Parse PDF/TXT for guest sessions (no DB storage)
router.post('/guest/parse', upload.single('document'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ msg: 'No file uploaded' });
    }

    const parsedText = await extractTextFromUpload(req.file);
    const safeName = sanitizeFilename(req.file.originalname);
    const existingLength = Math.max(0, parseInt(req.body?.currentContextLength, 10) || 0);
    const remainingChars = MAX_TOTAL_CONTEXT_CHARS - existingLength;

    if (remainingChars <= 100) {
      return res.status(400).json({ msg: 'Document context limit reached for this conversation.' });
    }

    const contextAttachment = buildContextAttachment(safeName, parsedText, remainingChars);
    res.json({
      msg: 'Document processed for this session',
      title: safeName,
      context: contextAttachment,
    });
  } catch (err) {
    console.error('Guest document upload error:', err.message);
    res.status(err.status || 500).json({ msg: err.status ? err.message : 'Server error processing document' });
  }
});

// @route   POST /api/docs/upload/:chatId
// @desc    Upload document and attach text context to authenticated chat
router.post('/upload/:chatId', auth, upload.single('document'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.chatId)) {
      return res.status(404).json({ msg: 'Chat not found or unauthorized' });
    }
    if (!req.file) {
      return res.status(400).json({ msg: 'No file uploaded' });
    }

    const chat = await Chat.findOne({ _id: req.params.chatId, userId: req.user.id });
    if (!chat) {
      return res.status(404).json({ msg: 'Chat not found or unauthorized' });
    }

    const currentContext = chat.systemContext || '';
    const remainingChars = MAX_TOTAL_CONTEXT_CHARS - currentContext.length;
    if (remainingChars <= 100) {
      return res.status(400).json({
        msg: 'Document context limit reached for this chat. Start a new conversation to upload more files.'
      });
    }

    const parsedText = await extractTextFromUpload(req.file);
    const safeName = sanitizeFilename(req.file.originalname);
    const contextAttachment = buildContextAttachment(safeName, parsedText, remainingChars);

    chat.systemContext = currentContext + contextAttachment;
    chat.docsUploaded = (chat.docsUploaded || 0) + 1;
    await chat.save();

    await User.findByIdAndUpdate(req.user.id, {
      $inc: { totalDocsUploaded: 1 },
      $set: { lastActiveAt: new Date() }
    });

    res.json({ msg: 'Document processed and context added to chat', title: safeName });
  } catch (err) {
    console.error('Document upload error:', err.message);
    res.status(err.status || 500).json({ msg: err.status ? err.message : 'Server error processing document' });
  }
});

module.exports = router;
