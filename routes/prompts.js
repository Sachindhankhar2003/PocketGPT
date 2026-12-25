const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const PromptPocket = require('../models/PromptPocket');
const Chat = require('../models/Chat');

// @route   GET /api/prompts
// @desc    Get signed-in user's synced Prompt Pocket (prompts, chains, modifiers)
router.get('/', auth, async (req, res) => {
  try {
    const doc = await PromptPocket.findOne({ userId: req.user.id });
    if (!doc) {
      return res.json({ prompts: [], chains: [], activeModifiers: [], updatedAt: null });
    }
    res.json({
      prompts: doc.prompts || [],
      chains: doc.chains || [],
      activeModifiers: doc.activeModifiers || [],
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    console.error('Get prompts error:', err.message);
    res.status(500).json({ msg: 'Server Error' });
  }
});

// @route   PUT /api/prompts/sync
// @desc    Save/sync Prompt Pocket (prompts, chains, modifiers) for signed-in user
router.put('/sync', auth, async (req, res) => {
  try {
    const { prompts, chains, activeModifiers } = req.body || {};

    const cleanPrompts = Array.isArray(prompts)
      ? prompts
          .filter((p) => p && typeof p.id === 'string' && typeof p.content === 'string')
          .slice(0, 200)
          .map((p) => ({
            id: p.id.slice(0, 80),
            shortcut: String(p.shortcut || 'prompt').slice(0, 40),
            title: String(p.title || 'Untitled Prompt').slice(0, 120),
            category: String(p.category || 'General').slice(0, 40),
            content: p.content.slice(0, 8000),
            tags: Array.isArray(p.tags) ? p.tags.slice(0, 10).map((t) => String(t).slice(0, 30)) : [],
            isStyle: Boolean(p.isStyle),
            createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
          }))
      : [];

    const cleanChains = Array.isArray(chains)
      ? chains
          .filter((c) => c && typeof c.id === 'string' && Array.isArray(c.steps))
          .slice(0, 50)
          .map((c) => ({
            id: c.id.slice(0, 80),
            title: String(c.title || 'Untitled Chain').slice(0, 120),
            steps: c.steps
              .filter((s) => typeof s === 'string' && s.trim())
              .slice(0, 5)
              .map((s) => s.slice(0, 4000)),
            createdAt: typeof c.createdAt === 'string' ? c.createdAt : new Date().toISOString(),
          }))
      : [];

    const cleanModifiers = Array.isArray(activeModifiers)
      ? activeModifiers.filter((m) => typeof m === 'string').slice(0, 10)
      : [];

    const doc = await PromptPocket.findOneAndUpdate(
      { userId: req.user.id },
      {
        $set: {
          prompts: cleanPrompts,
          chains: cleanChains,
          activeModifiers: cleanModifiers,
        },
      },
      { upsert: true, new: true }
    );

    res.json({
      msg: 'Prompt Pocket synced to cloud',
      prompts: doc.prompts,
      chains: doc.chains,
      activeModifiers: doc.activeModifiers,
      updatedAt: doc.updatedAt,
    });
  } catch (err) {
    console.error('Sync prompts error:', err.message);
    res.status(500).json({ msg: 'Server Error' });
  }
});

// @route   POST /api/prompts/import-chats
// @desc    Import local guest chats into signed-in user's MongoDB account
router.post('/import-chats', auth, async (req, res) => {
  try {
    const { chats } = req.body || {};
    if (!Array.isArray(chats) || chats.length === 0) {
      return res.status(400).json({ msg: 'No guest chats provided to import' });
    }

    const docsToInsert = chats
      .filter((c) => c && Array.isArray(c.messages) && c.messages.length > 0)
      .slice(0, 50)
      .map((c) => ({
        userId: req.user.id,
        title: String(c.title || 'Imported Chat').trim().slice(0, 120),
        model: typeof c.model === 'string' ? c.model.slice(0, 100) : 'auto',
        systemContext: typeof c.systemContext === 'string' ? c.systemContext.slice(0, 30000) : '',
        docsUploaded: Math.max(0, Number(c.docsUploaded) || 0),
        messages: c.messages
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
          .slice(-200)
          .map((m) => ({
            role: m.role,
            content: m.content.slice(0, 16000),
            timestamp: m.timestamp ? new Date(m.timestamp) : new Date(),
          })),
      }))
      .filter((d) => d.messages.length > 0);

    if (!docsToInsert.length) {
      return res.status(400).json({ msg: 'No valid messages found in guest chats' });
    }

    const inserted = await Chat.insertMany(docsToInsert);
    res.status(201).json({ msg: `Imported ${inserted.length} conversations`, count: inserted.length });
  } catch (err) {
    console.error('Import guest chats error:', err.message);
    res.status(500).json({ msg: 'Server Error' });
  }
});

module.exports = router;
