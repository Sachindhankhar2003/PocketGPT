const mongoose = require('mongoose');

const MessageSchema = new mongoose.Schema({
  role: {
    type: String,
    enum: ['user', 'assistant', 'system'],
    required: true
  },
  content: {
    type: String,
    required: true
  },
  model: {
    type: String,
    default: ''
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
});

const ChatSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  title: {
    type: String,
    default: 'New Conversation',
    trim: true,
    maxlength: 120
  },
  messages: [MessageSchema],
  systemContext: {
    type: String,
    default: ''
  },
  model: {
    type: String,
    default: 'auto'
  },
  docsUploaded: {
    type: Number,
    default: 0
  }
}, {
  timestamps: true
});

ChatSchema.index({ userId: 1, updatedAt: -1 });

module.exports = mongoose.model('Chat', ChatSchema);
