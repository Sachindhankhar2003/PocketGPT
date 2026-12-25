const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();
const Chat = require('../models/Chat');
const User = require('../models/User');
const auth = require('../middleware/auth');

// @route   GET /api/analytics/stats
// @desc    Get per-user stats for the Dashboard (auth required, uses aggregation)
router.get('/stats', auth, async (req, res) => {
  try {
    const userId = new mongoose.Types.ObjectId(req.user.id);
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [chatAgg] = await Chat.aggregate([
      { $match: { userId } },
      {
        $project: {
          messageCount: { $size: { $ifNull: ['$messages', []] } },
          createdThisWeek: { $cond: [{ $gte: ['$createdAt', sevenDaysAgo] }, 1, 0] },
          recentMessagesCount: {
            $size: {
              $filter: {
                input: { $ifNull: ['$messages', []] },
                as: 'm',
                cond: { $gte: ['$$m.timestamp', sevenDaysAgo] }
              }
            }
          }
        }
      },
      {
        $group: {
          _id: null,
          totalChats: { $sum: 1 },
          totalMessages: { $sum: '$messageCount' },
          chatsThisWeek: { $sum: '$createdThisWeek' },
          messagesThisWeek: { $sum: '$recentMessagesCount' }
        }
      }
    ]);

    const user = await User.findById(req.user.id).select('totalDocsUploaded');

    res.json({
      totalChats: chatAgg?.totalChats || 0,
      totalMessages: chatAgg?.totalMessages || 0,
      docsUploaded: user?.totalDocsUploaded || 0,
      chatsThisWeek: chatAgg?.chatsThisWeek || 0,
      messagesThisWeek: chatAgg?.messagesThisWeek || 0,
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Server error' });
  }
});

// @route   GET /api/analytics
// @desc    Get global platform stats (admin only)
router.get('/', auth, async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.id).select('role');
    if (!currentUser || currentUser.role !== 'admin') {
      return res.status(403).json({ msg: 'Admin access required' });
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [totalUsers, activeUsers, chatAgg] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ lastActiveAt: { $gte: sevenDaysAgo } }),
      Chat.aggregate([
        {
          $project: {
            messageCount: { $size: { $ifNull: ['$messages', []] } }
          }
        },
        {
          $group: {
            _id: null,
            totalConversations: { $sum: 1 },
            totalMessages: { $sum: '$messageCount' }
          }
        }
      ])
    ]);

    const totalConversations = chatAgg[0]?.totalConversations || 0;
    const totalMessages = chatAgg[0]?.totalMessages || 0;
    const avgMessagesPerConversation =
      totalConversations > 0
        ? parseFloat((totalMessages / totalConversations).toFixed(2))
        : 0;

    res.json({
      totalUsers,
      activeUsers,
      totalMessages,
      totalConversations,
      avgMessagesPerConversation,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ msg: 'Server error' });
  }
});

module.exports = router;
