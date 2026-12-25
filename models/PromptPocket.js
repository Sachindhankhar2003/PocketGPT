const mongoose = require('mongoose');

const PromptItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  shortcut: { type: String, required: true },
  title: { type: String, required: true },
  category: { type: String, default: 'General' },
  content: { type: String, required: true },
  tags: { type: [String], default: [] },
  isStyle: { type: Boolean, default: false },
  createdAt: { type: String, default: () => new Date().toISOString() },
}, { _id: false });

const ChainItemSchema = new mongoose.Schema({
  id: { type: String, required: true },
  title: { type: String, required: true },
  steps: { type: [String], default: [] },
  createdAt: { type: String, default: () => new Date().toISOString() },
}, { _id: false });

const PromptPocketSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    unique: true,
    index: true,
  },
  prompts: { type: [PromptItemSchema], default: [] },
  chains: { type: [ChainItemSchema], default: [] },
  activeModifiers: { type: [String], default: [] },
}, {
  timestamps: true,
});

module.exports = mongoose.model('PromptPocket', PromptPocketSchema);
